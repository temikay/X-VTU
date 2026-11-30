import { NextRequest, NextResponse } from 'next/server';

const API_BASE =
  process.env.XVTU_API_URL ?? 'http://localhost:4000/api';

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

async function proxy(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;

  const allowedPaths = ['forgot-password', 'reset-password'];

  if (path.length !== 1 || !allowedPaths.includes(path[0])) {
    return NextResponse.json(
      { message: 'Endpoint not found.' },
      { status: 404 },
    );
  }

  try {
    const upstream = await fetch(
      `${API_BASE}/vendor-auth/${path[0]}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: await request.text(),
        cache: 'no-store',
      },
    );

    const responseBody = await upstream.text();

    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: {
        'Content-Type':
          upstream.headers.get('content-type') ?? 'application/json',
      },
    });
  } catch {
    return NextResponse.json(
      { message: 'Unable to reach the X-VTU API.' },
      { status: 502 },
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  return proxy(request, context);
}