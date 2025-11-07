import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { LogoIcon, EyeIcon, EyeOffIcon } from './Icons';

interface LoginScreenProps {
  onLogin: (user: string, pass: string) => boolean;
  onLoginSuccess: () => void;
  loginError: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin, onLoginSuccess, loginError }) => {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const isRemembered = localStorage.getItem('rememberMe') === 'true';
    if (isRemembered) {
      setUsername(localStorage.getItem('username') || '');
      setPassword(localStorage.getItem('password') || '');
      setRememberMe(true);
    }
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    // Simulate network delay
    setTimeout(() => {
      const success = onLogin(username, password);
      if (success) {
        if (rememberMe) {
          localStorage.setItem('rememberMe', 'true');
          localStorage.setItem('username', username);
          localStorage.setItem('password', password);
        } else {
          localStorage.removeItem('rememberMe');
          localStorage.removeItem('username');
          localStorage.removeItem('password');
        }
        onLoginSuccess();
      } else {
        setIsLoading(false);
      }
    }, 500);
  };

  return (
    <div className="max-w-md w-full mx-auto mt-8 md:mt-16">
        <div className="bg-white/60 backdrop-blur-xl p-8 rounded-2xl shadow-xl border border-white/20">
          <div className="text-center mb-8">
            <LogoIcon className="h-16 w-16 text-emerald-600 mx-auto" />
            <h2 className="text-3xl font-bold mt-4 text-slate-800">{t('loginTitle')}</h2>
            <p className="text-slate-600 mt-1">{t('loginSubheading')}</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-slate-700">
                {t('usernameLabel')}
              </label>
              <div className="mt-1">
                <input
                  id="username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full px-4 py-3 bg-white/80 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm"
                  placeholder="admin"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password"className="block text-sm font-medium text-slate-700">
                {t('passwordLabel')}
              </label>
              <div className="mt-1 relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-3 pr-10 bg-white/80 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition shadow-sm"
                  placeholder="password"
                />
                 <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-sm leading-5 text-slate-500 hover:text-slate-800 transition-colors"
                    aria-label={showPassword ? t('hidePasswordLabel') : t('showPasswordLabel')}
                    title={showPassword ? t('hidePasswordLabel') : t('showPasswordLabel')}
                  >
                    {showPassword ? (
                      <EyeOffIcon className="h-5 w-5" />
                    ) : (
                      <EyeIcon className="h-5 w-5" />
                    )}
                  </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
                <div className="flex items-center">
                    <input
                        id="remember-me"
                        name="remember-me"
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-4 w-4 text-emerald-600 focus:ring-emerald-500 border-slate-300 rounded"
                    />
                    <label htmlFor="remember-me" className="ml-2 block text-sm text-slate-900">
                        {t('rememberMeLabel')}
                    </label>
                </div>
            </div>
            
            {loginError && <p className="text-red-600 text-sm text-center -mt-2">{loginError}</p>}

            <div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full flex justify-center py-3 px-4 border border-transparent rounded-lg shadow-sm text-base font-semibold text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 disabled:bg-slate-400 disabled:cursor-not-allowed transition-all duration-300"
              >
                {isLoading ? t('submitLoading') : t('loginButton')}
              </button>
            </div>
          </form>
        </div>
    </div>
  );
};