const API_BASE = '/api/v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    const msg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }

  return data as T;
}

export const CATEGORY_IMAGES: Record<string, string> = {
  'Roadside Eatery': '/src/assets/images/category_roadside_eatery_1796714110206.jpg',
  'Traditional Item Shop': '/src/assets/images/category_traditional_shop_1796714112654.jpg',
  'Iconic Business': '/src/assets/images/category_iconic_business_1796714112589.jpg',
};

export const HERO_IMAGE = '/src/assets/images/hero_tamil_nadu_heritage_1796714109803.jpg';
export const REGION_IMAGE = '/src/assets/images/region_nilgiris_coastal_1796714111421.jpg';
