const BACKEND = 'https://ubwiza-boutique.onrender.com';

export default {
  async fetch(request, env) {
    const { pathname, search } = new URL(request.url);
    if (/^\/(api|uploads)\/|^\/logo\.png$/.test(pathname)) {
      return fetch(new Request(BACKEND + pathname + search, request));
    }
    return env.ASSETS.fetch(request);
  },
};