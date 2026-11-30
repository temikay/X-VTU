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
  const cookieStore = await cookies();
  const token = cookieStore.get('x_vtu_vendor_session')?.value;

  if (!token) {
    return NextResponse.json(
      { message: 'Authentication required.' },
      { status: 401 },
    );
  }

  const { path } = await context.params;
  const endpoint = `${API_BASE}/vendors/${path
    .map(encodeURIComponent)
    .join('/')}`;

  const headers = new Headers({
    Authorization: `Bearer ${token}`,
  });

  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('Content-Type', contentType);

  const body =
    request.method === 'GET' || request.method === 'HEAD'
      ? undefined
      : await request.text();

  try {
    const upstream = await fetch(endpoint, {
      method: request.method,
      headers,
      body,
      cache: 'no-store',
    });

    const responseBody = await upstream.text();

    const response = new NextResponse(responseBody, {
      status: upstream.status,
      headers: {
        'Content-Type':
          upstream.headers.get('content-type') ?? 'application/json',
      },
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
    return NextResponse.json(
      { message: 'Unable to reach the X-VTU API.' },
      { status: 502 },
    );
  }
}

export async function GET(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export async function POST(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}