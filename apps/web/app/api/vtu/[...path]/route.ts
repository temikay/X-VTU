import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

const API_BASE = process.env.XVTU_API_URL ?? 'http://localhost:4000/api';
// Only these API areas are reachable through this proxy.
const ALLOWED = new Set(['purchases', 'catalog', 'wallets', 'wallet-funding']);

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxy(request: NextRequest, context: RouteContext) {
  const token = (await cookies()).get('x_vtu_vendor_session')?.value;
  if (!token) {
    return NextResponse.json({ message: 'Authentication required.' }, { status: 401 });
  }

  const { path } = await context.params;
  if (!ALLOWED.has(path[0])) {
    return NextResponse.json({ message: 'Not found.' }, { status: 404 });
  }

  const endpoint = `${API_BASE}/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;
  const headers = new Headers({ Authorization: `Bearer ${token}` });
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);
  const idempotencyKey = request.headers.get('idempotency-key');
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);

  const body = request.method === 'GET' ? undefined : await request.text();

  try {
    const upstream = await fetch(endpoint, { method: request.method, headers, body, cache: 'no-store' });
    const text = await upstream.text();
    const response = new NextResponse(text, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' },
    });
    if (upstream.status === 401) {
      response.cookies.set('x_vtu_vendor_session', '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
      });
    }
    return response;
  } catch {
    return NextResponse.json({ message: 'Unable to reach the X-VTU API.' }, { status: 502 });
  }
}

export async function GET(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export async function POST(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}