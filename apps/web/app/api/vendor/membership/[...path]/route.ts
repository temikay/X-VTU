import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

const API_BASE =
  process.env.XVTU_API_URL ?? 'http://localhost:4000/api';

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

async function proxy(
  request: NextRequest,
  context: RouteContext,
) {
  const { path } = await context.params;
  const token = (await cookies()).get('x_vtu_membership_session')?.value;

  if (!token) {
    return NextResponse.json(
      { message: 'Your membership activation session has expired. Please sign in again.' },
      { status: 401 },
    );
  }

  const segments = path.map((part) => encodeURIComponent(part));
  const endpoint =
    segments[0] === 'status'
      ? `${API_BASE}/membership/activation`
      : `${API_BASE}/membership/activation/${segments.join('/')}`;

  try {
    const upstream = await fetch(endpoint, {
      method: request.method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(request.method !== 'GET'
          ? { 'Content-Type': 'application/json' }
          : {}),
      },
      ...(request.method !== 'GET'
        ? { body: await request.text() }
        : {}),
      cache: 'no-store',
    });

    const body = await upstream.text();
    const response = new NextResponse(body, {
      status: upstream.status,
      headers: {
        'Content-Type':
          upstream.headers.get('content-type') ?? 'application/json',
      },
    });

    if (upstream.status === 401) {
      response.cookies.set('x_vtu_membership_session', '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
      });
    }

    if (segments[0] === 'verify' && upstream.ok) {
      try {
        const result = JSON.parse(body);
        if (
          result.success === true ||
          result.status === 'SUCCESSFUL' ||
          result.membershipStatus === 'ACTIVE'
        ) {
          response.cookies.set('x_vtu_membership_session', '', {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            path: '/',
            maxAge: 0,
          });
        }
      } catch {
        // Leave the activation session unchanged if the response is not JSON.
      }
    }

    return response;
  } catch {
    return NextResponse.json(
      { message: 'Unable to reach the X-VTU API.' },
      { status: 502 },
    );
  }
}

export async function GET(
  request: NextRequest,
  context: RouteContext,
) {
  return proxy(request, context);
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return proxy(request, context);
}