import { NextResponse } from 'next/server';

const ANAM_API_KEY = process.env.ANAM_API_KEY;

export async function POST(req: Request) {
  try {
    if (!ANAM_API_KEY) {
      return NextResponse.json(
        { error: 'ANAM_API_KEY is not configured' },
        { status: 500 }
      );
    }

    const body = await req.json();
    const { systemPrompt } = body;

    // Persona config - all settings centralized here
    const config = {
      name: 'Annunaki',
      avatarId: 'ab64bdcc-c491-4bd6-bf26-b7e0bf017c56',
      voiceId: '8d4bcbc3-52c2-4798-a42d-537c4fcc48e4',
      llmId: 'b4f89001-9638-4879-a9c3-02cc9f9f2004',
      systemPrompt: systemPrompt || `Hi. I'm Protostar. Keep it SHORT - tokens cost money.`,
      toolIds: ["d4b66c05-0e85-45e6-9524-8d61cdcec9db"],
    };

    console.log('[Anam API] Creating session with config:', JSON.stringify(config, null, 2));
    console.log('[Anam API] Client tools count:', config.toolIds?.length);
    // console.log('[Anam API] Tool names:', config.clientTools?.map((t: { name: string }) => t.name));

    // Exchange API key for session token
    const response = await fetch('https://api.anam.ai/v1/auth/session-token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ANAM_API_KEY}`,
      },
      body: JSON.stringify({ personaConfig: config }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Anam API] Error response:', errorText);
      console.error('[Anam API] Failed config that was sent:', JSON.stringify(config, null, 2));
      return NextResponse.json(
        { error: 'Failed to create session token' },
        { status: response.status }
      );
    }

    const data = await response.json();
    console.log('[Anam API] Session created successfully. Token:', data.sessionToken?.substring(0, 20) + '...');
    // console.log('[Anam API] ✓ Tools were included in request:', config.clientTools ? 'YES' : 'NO');
    return NextResponse.json({ sessionToken: data.sessionToken });

  } catch (error) {
    console.error('Session creation error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
