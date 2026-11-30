
import { NextRequest, NextResponse } from 'next/server';

const API_BASE =
  process.env.XVTU_API_URL ?? 'http://localhost:4000/api';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const upstream = await fetch(`${API_BASE}/admin-auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    const result = await upstream.json();

    if (!upstream.ok) {
      return NextResponse.json(
        { message: result.message ?? 'Login failed.' },
        { status: upstream.status },
      );
    }

    if (typeof result.accessToken !== 'string') {
      return NextResponse.json(
        { message: 'Invalid authentication response.' },
        { status: 502 },
      );
    }

    const response = NextResponse.json({
      message: result.message,
      administrator: result.administrator,
    });

    response.cookies.set('x_vtu_admin_session', result.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: result.expiresIn ?? 3600,
    });

    return response;
  } catch {
    return NextResponse.json(
      { message: 'Unable to connect to the authentication service.' },
      { status: 503 },
    );
  }
}
