const env = import.meta.env;

export const APP_NAME = env.VITE_APP_NAME || 'Ubwiza Boutique';

const renderBackendUrl = 'https://ubwiza-boutique.onrender.com';

export const apiBaseUrl = (env.VITE_API_URL || (env.PROD ? renderBackendUrl : '')).replace(/\/$/, '');
export const assetBaseUrl = (env.VITE_ASSET_URL || (env.PROD ? renderBackendUrl : '')).replace(/\/$/, '');
