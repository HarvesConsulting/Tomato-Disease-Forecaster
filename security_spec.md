# Security Specification — Harvest Consulting Shared Database (Tomato Disease Forecaster Stage 2)

## 1. Data Invariants

1. **Shared Collections Ownership (`farm_profiles`, `fields`, `field_seasons`)**:
   - Every document in `farm_profiles`, `fields`, and `field_seasons` is owned by a single verified Firebase Auth user (`ownerId == request.auth.uid && request.auth.token.email_verified == true`).
   - No user may read (`get` or `list`), create, update, or delete another user's farm, field passport, or growing season.
   - `fields/{fieldId}` may only be created if `ownsFarm(incoming().farmId)` holds; `field_seasons/{seasonId}` may only be created if `ownsField(incoming().fieldId)` holds.
2. **Disease Forecaster Config Collection (`disease_forecast_configs/{configId}`)**:
   - Stores ONLY Disease Forecaster-specific parameters (`selectedDiseases`, `customDiseasesSelected`, `forecastDays`, optional `modelSettings`, optional `riskFactors`, optional `lastForecastSummary`) linked to `fieldId` and `seasonId`.
   - NEVER duplicates shared FieldPassport or FieldSeason attributes (`fieldName`, `latitude`, `longitude`, `areaHa`, `hybridName`, `plantingDate`, etc.).
   - Creation requires `isValidId(configId)`, `incoming().configId == configId`, `incoming().ownerId == request.auth.uid`, `ownsField(incoming().fieldId)`, `ownsFieldSeason(incoming().seasonId)`, and `get(/databases/$(database)/documents/field_seasons/$(incoming().seasonId)).data.fieldId == incoming().fieldId`.
   - Updates forbid mutating immutable relational keys (`configId`, `ownerId`, `fieldId`, `seasonId`, `createdAt`) and strictly enforce `incoming().updatedAt == request.time` and `affectedKeys().hasOnly(...)`.
   - List queries MUST be owner-scoped (`allow list: if isSignedIn() && resource.data.ownerId == request.auth.uid;`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Identity Spoofing on Create**: `disease_forecast_configs/tdf_f1__s1` with `ownerId: "victim-uid"` sent by `attacker-uid`.
2. **Unverified Email Write**: Valid `disease_forecast_configs` payload where `request.auth.token.email_verified == false`.
3. **Orphaned Field Reference**: `disease_forecast_configs/tdf_fake__s1` referencing a non-existent or foreign `fieldId`.
4. **Cross-Field Season Mismatch**: `disease_forecast_configs/tdf_f1__s2` where `seasonId` belongs to `f2 != f1`.
5. **Shadow / Ghost Field Injection (Create)**: Adding `"isAdmin": true` or duplicated `"fieldName": "Hack"` to `disease_forecast_configs`.
6. **Shadow Field Injection (Update)**: Patching `disease_forecast_configs` with an undeclared key `"overrideRisk": "low"`.
7. **Immutable Key Tampering (Update)**: Attempting to change `ownerId`, `fieldId`, `seasonId`, or `createdAt` during an update.
8. **Client-Forged Timestamps**: Supplying a client timestamp instead of `request.time` for `createdAt` or `updatedAt`.
9. **Resource Poisoning via Oversized ID**: Creating `disease_forecast_configs/{200-char-id}` or ID with invalid characters (`../evil`).
10. **Array Flood / Invalid Forecast Days**: Submitting `selectedDiseases` with >12 items, empty array, non-string first item, or `forecastDays: 99`.
11. **Cross-User Read / Blanket List**: Executing `get` on another user's `fields/{id}` or unscoped `list` on `disease_forecast_configs` without `where('ownerId', '==', uid)`.
12. **Value Poisoning on Update**: Updating whitelisted key `forecastDays` to `"14"` (string) or `lastForecastSummary.updatedAtIso` to a 500-char string.
