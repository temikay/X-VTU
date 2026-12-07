import { NextRequest, NextResponse } from 'next/server';

const API_BASE = process.env.XVTU_API_URL ?? 'http://localhost:4000/api';

// Public vendor registration. Proxied server-side so the browser never calls the API directly.
export async function POST(request: NextRequest) {
  const body = await request.text();

  try {
    const upstream = await fetch(`${API_BASE}/vendors/applications`, {
      method: 'POST',
      headers: { 'Content-Type': request.headers.get('content-type') ?? 'application/json' },
      body,
      cache: 'no-store',
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' },
    });
  } catch {
    return NextResponse.json({ message: 'Unable to reach the X-VTU API.' }, { status: 502 });
  }
}