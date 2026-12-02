/** Značka aplikácie – meno trénera sa dá zmeniť premennou VITE_BRAND_NAME. */
export const BRAND = {
  name: (import.meta.env.VITE_BRAND_NAME as string | undefined) || 'Mario',
  tagline: 'osobný tréner',
  allowSignup: import.meta.env.VITE_ALLOW_SIGNUP === 'true',
};
export const BRAND_INITIAL = BRAND.name.trim()[0]?.toUpperCase() ?? 'M';
