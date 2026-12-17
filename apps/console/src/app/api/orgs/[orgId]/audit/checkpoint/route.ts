/**
 * `GET /api/orgs/:orgId/audit/checkpoint`: descarga un punto de control de la auditoría.
 * Autor: Ing. Heri Espinosa
 *
 * La consola descarga la cadena completa, la verifica por su cuenta y, SOLO si está íntegra,
 * entrega su último eslabón como archivo JSON. Con la cadena rota responde 409: un punto de
 * control de una historia ya manipulada no protegería nada.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { buildAuditReport, checkpointFileName, checkpointFromReport } from '../../../../../../core/audit-report';
import { cookieNames, fetchAllAuditEvents, relayApi } from '../../../../../../infrastructure/console-server';
import { RelayConsoleError } from '../../../../../../infrastructure/relay-console-api';

export const dynamic = 'force-dynamic';

const ParamsSchema = z.object({ orgId: z.string().uuid() });

export async function GET(request: NextRequest, context: { params: Promise<{ orgId: string }> }) {
  const parsed = ParamsSchema.safeParse(await context.params);
  const token = request.cookies.get(cookieNames().session.name)?.value;
  if (!parsed.success || !token) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const { orgId } = parsed.data;
  try {
    const events = await fetchAllAuditEvents(relayApi(), token, orgId);
    const checkpoint = checkpointFromReport(orgId, buildAuditReport(orgId, events), Date.now());
    if (!checkpoint) {
      return NextResponse.json({ error: 'AUDIT_CHAIN_BROKEN' }, { status: 409 });
    }
    return new NextResponse(`${JSON.stringify(checkpoint, null, 2)}\n`, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${checkpointFileName(checkpoint)}"`,
      },
    });
  } catch (error) {
    const status = error instanceof RelayConsoleError && error.code === 'CONSOLE_SESSION_INVALID' ? 401 : 404;
    return NextResponse.json({ error: 'NOT_FOUND' }, { status });
  }
}
