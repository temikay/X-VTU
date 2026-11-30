
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';

const API_BASE =
  process.env.XVTU_API_URL ?? 'http://localhost:4000/api';

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

async function forward(
  request: NextRequest,
  context: RouteContext,
) {
  const cookieStore = await cookies();
  const token = cookieStore.get('x_vtu_admin_session')?.value;

  if (!token) {
    return NextResponse.json(
      { message: 'Administrator authentication is required.' },
      { status: 401 },
    );
  }

  const { path } = await context.params;
  const endpoint = `${API_BASE}/admin/${path.map(encodeURIComponent).join('/')}`;

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };

    const contentType = request.headers.get('content-type');

    if (contentType) {
      headers['Content-Type'] = contentType;
    }

    const upstream = await fetch(endpoint, {
      method: request.method,
      headers,
      body:
        request.method === 'GET' || request.method === 'HEAD'
          ? undefined
          : await request.text(),
      cache: 'no-store',
    });

    const responseBody = await upstream.text();

    const response = new NextResponse(responseBody || null, {
      status: upstream.status,
      headers: {
        'Content-Type':
          upstream.headers.get('content-type') ?? 'application/json',
        'Cache-Control': 'no-store',
      },
    });

    if (upstream.status === 401) {
      response.cookies.set('x_vtu_admin_session', '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
      });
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
  return forward(request, context);
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext,
) {
  return forward(request, context);
}

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  return forward(request, context);
}