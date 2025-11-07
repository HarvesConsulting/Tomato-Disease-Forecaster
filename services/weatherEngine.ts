import { format, addDays, startOfToday, isBefore, parseISO } from 'date-fns';
import type { DailyData, HourlyData, RainData } from '../types';

const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

// Helper to process raw API data into our structured format
function processWeatherData(data: any): { daily: DailyData[], hourly: HourlyData[], rain: RainData[] } {
    const dailyDataMap = new Map<string, Partial<DailyData>>();
    const rainDataMap = new Map<string, RainData>();

    // Process daily data for rain
    if (data.daily && data.daily.time) {
        data.daily.time.forEach((dateStr: string, index: number) => {
            const date = new Date(dateStr);
            if(!isNaN(date.getTime())) {
                rainDataMap.set(dateStr, {
                    date: date,
                    rain: data.daily.precipitation_sum[index] ?? 0,
                });
            }
        });
    }
    
    // Process hourly data to create daily summaries
    if (data.hourly && data.hourly.time) {
        data.hourly.time.forEach((datetimeStr: string, index: number) => {
            const date = new Date(datetimeStr);
            if (isNaN(date.getTime())) return;

            const dateKey = format(date, 'yyyy-MM-dd');
            
            if (!dailyDataMap.has(dateKey)) {
                dailyDataMap.set(dateKey, {
                    date: new Date(dateKey),
                    wetHours: 0,
                    condHours: 0, // Late Blight
                    grayMoldFavorableHours: 0,
                    alternariaFavorableHours: 0,
                    bacteriosisFavorableHours: 0,
                });
            }

            const day = dailyDataMap.get(dateKey)!;
            const temp = data.hourly.temperature_2m[index];
            const humidity = data.hourly.relative_humidity_2m[index];
            const precipitation = data.hourly.precipitation[index];
            
            // An hour is considered "wet" if humidity is high OR it's raining.
            const isWetHour = humidity >= 90 || precipitation > 0;

            if (isWetHour) { 
                day.wetHours!++;

                // Conditions for Late Blight (Фітофтороз)
                if (temp >= 13 && temp <= 26) {
                    day.condHours!++;
                }
                // Conditions for Gray Mold (Сіра гниль)
                if (temp >= 15 && temp <= 28) {
                    day.grayMoldFavorableHours!++;
                }
                // Conditions for Alternaria (Альтернаріоз)
                if (temp >= 15 && temp <= 30) {
                    day.alternariaFavorableHours!++;
                }
                // Conditions for Bacteriosis (Бактеріоз)
                if (temp >= 20 && temp <= 32) {
                    day.bacteriosisFavorableHours!++;
                }
            }
        });
    }

    // Finalize daily data calculations
    dailyDataMap.forEach(day => {
        const dateString = format(day.date!, 'yyyy-MM-dd');
        day.rain = rainDataMap.get(dateString)?.rain ?? 0;
    });

    const daily = Array.from(dailyDataMap.values()) as DailyData[];
    daily.sort((a,b) => a.date.getTime() - b.date.getTime());
    
    const rain = Array.from(rainDataMap.values());
    rain.sort((a,b) => a.date.getTime() - b.date.getTime());

    // Create hourly data array
    const hourly: HourlyData[] = data.hourly.time.map((datetimeStr: string, index: number) => {
        const date = new Date(datetimeStr);
        return {
            date: date,
            hour: date.getHours(),
            temperature: data.hourly.temperature_2m[index],
            humidity: data.hourly.relative_humidity_2m[index],
            windspeed: data.hourly.wind_speed_10m[index],
            precipitation: data.hourly.precipitation[index],
        };
    }).filter((h: HourlyData) => !isNaN(h.date.getTime()));

    return { daily, hourly, rain };
}

export async function fetchCombinedWeather(lat: number, lon: number, startDateStr: string, endDateStr: string): Promise<{ daily: DailyData[], hourly: HourlyData[], rain: RainData[] }> {
    const today = startOfToday();
    const startDate = parseISO(startDateStr);
    const endDate = parseISO(endDateStr);

    let archivePromise = Promise.resolve(null);
    let forecastPromise = Promise.resolve(null);

    const params = {
        latitude: lat.toString(),
        longitude: lon.toString(),
        hourly: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m',
        daily: 'precipitation_sum',
        timezone: 'Europe/Kiev'
    };

    // --- Determine which APIs to call based on the date range ---

    // 1. Check if we need historical data
    if (isBefore(startDate, today)) {
        const archiveEndDate = isBefore(endDate, today) ? endDateStr : format(addDays(today, -1), 'yyyy-MM-dd');
        const archiveParams = new URLSearchParams({ ...params, start_date: startDateStr, end_date: archiveEndDate });
        const archiveUrl = `${ARCHIVE_URL}?${archiveParams.toString()}`;
        archivePromise = fetch(archiveUrl).then(res => {
            if (!res.ok) throw new Error('Не вдалося завантажити історичні дані про погоду.');
            return res.json();
        });
    }

    // 2. Check if we need forecast data
    if (!isBefore(endDate, today)) {
        const forecastStartDate = isBefore(startDate, today) ? format(today, 'yyyy-MM-dd') : startDateStr;
        const forecastParams = new URLSearchParams({ ...params, start_date: forecastStartDate, end_date: endDateStr });
        const forecastUrl = `${FORECAST_URL}?${forecastParams.toString()}`;
        forecastPromise = fetch(forecastUrl).then(res => {
            if (!res.ok) throw new Error('Не вдалося завантажити прогноз погоди.');
            return res.json();
        });
    }
    
    const [archiveResult, forecastResult] = await Promise.all([archivePromise, forecastPromise]);

    if (!archiveResult && !forecastResult) {
        throw new Error('Не вдалося завантажити дані про погоду для вибраного діапазону.');
    }
    
    // --- Merge results from both APIs if necessary ---
    
    const combinedData = {
        hourly: { time: [], temperature_2m: [], relative_humidity_2m: [], precipitation: [], wind_speed_10m: [] },
        daily: { time: [], precipitation_sum: [] },
    };

    const merge = (source: any, target: any) => {
        if (!source) return;
        for (const key in target.hourly) {
            if (source.hourly?.[key]) {
                (target.hourly as any)[key].push(...source.hourly[key]);
            }
        }
        for (const key in target.daily) {
             if (source.daily?.[key]) {
                (target.daily as any)[key].push(...source.daily[key]);
            }
        }
    };
    
    merge(archiveResult, combinedData);
    merge(forecastResult, combinedData);

    return processWeatherData(combinedData);
}

// "Conditional" model for Late Blight, based on favorable hours and rain intervals
export function computeMultiSpraySchedule(dailyData: DailyData[], rainData: RainData[], plantingDate: Date, mode: 'forecast' | 'archive'): Date[] {
    const COND_HOURS_TRIGGER = 3;
    const RAIN_HIGH_THRESHOLD_MM = 12.7;

    const hasCond = (day: DailyData) => (day.condHours || 0) >= COND_HOURS_TRIGGER;

    const sprays: Date[] = [];
    if (!plantingDate) return [];

    const firstPossibleDate = mode === 'archive' ? addDays(plantingDate, 7) : plantingDate;

    // Find the first day with favorable conditions, at least 7 days after planting
    const firstSprayDay = dailyData.find(day => day.date >= firstPossibleDate && hasCond(day));
    if (!firstSprayDay) return [];

    sprays.push(firstSprayDay.date);
    let lastSprayDate = firstSprayDay.date;

    while (true) {
        const fiveDaysLater = addDays(lastSprayDate, 5);
        const sevenDaysLater = addDays(lastSprayDate, 7);

        // Check for heavy rain in the 5 days following the last spray
        const hadHeavyRain = rainData.some(
            rainDay => rainDay.date > lastSprayDate && rainDay.date <= fiveDaysLater && rainDay.rain >= RAIN_HIGH_THRESHOLD_MM
        );

        let nextSprayDate: Date | undefined;
        const searchStartDate = hadHeavyRain ? fiveDaysLater : sevenDaysLater;
        
        // Find the next day with favorable conditions after the interval
        const nextCandidate = dailyData.find(day => day.date >= searchStartDate && hasCond(day));
        
        if (nextCandidate) {
            nextSprayDate = nextCandidate.date;
        } else {
            break; // No more suitable days found
        }
        
        if (nextSprayDate <= lastSprayDate) break; // Safety break to prevent infinite loops

        sprays.push(nextSprayDate);
        lastSprayDate = nextSprayDate;
    }
    
    return sprays;
}


export function extractSuitableSprayHours(hourlyData: HourlyData[]): Record<string, string[]> {
    const suitableHours: Record<string, string[]> = {};

    for (const hour of hourlyData) {
        const dateKey = format(hour.date, 'dd.MM.yyyy');
        if (!suitableHours[dateKey]) {
            suitableHours[dateKey] = [];
        }

        const isGoodTemp = hour.temperature >= 10 && hour.temperature <= 28;
        const isLowWind = hour.windspeed <= 15; // km/h
        const noRain = hour.precipitation === 0;

        if (isGoodTemp && isLowWind && noRain) {
            suitableHours[dateKey].push(format(hour.date, 'HH:00'));
        }
    }
    return suitableHours;
}