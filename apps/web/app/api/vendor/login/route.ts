
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';

const API_BASE =
  process.env.XVTU_API_URL ?? 'http://localhost:4000/api';

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const upstream = await fetch(`${API_BASE}/vendor-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const result = await upstream.json();

    if (!upstream.ok) {
      return NextResponse.json(
        { message: result.message || 'Login failed.' },
        { status: upstream.status },
      );
    }

    const cookieStore = await cookies();

    if (result.activationRequired && result.activationToken) {
      cookieStore.set('x_vtu_membership_session', result.activationToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: result.expiresIn || 1800,
      });

      return NextResponse.json({
        authenticated: false,
        activationRequired: true,
        status: result.status,
        message: result.message,
      });
    }

    if (!result.authenticated || !result.accessToken) {
      return NextResponse.json(result);
    }

    cookieStore.set('x_vtu_vendor_session', result.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: result.expiresIn || 3600,
    });

    return NextResponse.json({
      authenticated: true,
      message: result.message,
      vendor: result.vendor,
    });
  } catch {
    return NextResponse.json(
      { message: 'Unable to reach the X-VTU API.' },
      { status: 502 },
    );
  }
}
