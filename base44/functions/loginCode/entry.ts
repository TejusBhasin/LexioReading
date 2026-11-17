import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { generateLoginCode, matchesCode, CODE_LENGTH } from '../../shared/loginCodes.ts';

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({} as any));
    const action = String(body?.action || 'verify');
    const email = String(body?.email || '').trim().toLowerCase();

    // ── Public: verify an email + code pair ────────────────────────────────
    if (action === 'verify') {
      const submitted = String(body?.code || '').trim();
      if (!email || !submitted) {
        return Response.json({ valid: false, error: 'Email and code are required' }, { status: 400 });
      }

      const { items } = await base44.asServiceRole.entities.LoginCode.filter(
        { user_email: email },
        { limit: 1 }
      );
      const record = items[0];
      // Unknown email and wrong code answer identically, so the page can't be
      // used to discover which addresses have accounts.
      if (!record || record.status !== 'active') {
        return Response.json({ valid: false, reason: 'invalid' });
      }
      if (record.locked_until && new Date(record.locked_until).getTime() > Date.now()) {
        return Response.json({ valid: false, reason: 'locked' }, { status: 429 });
      }

      if (!matchesCode(submitted, record.code || '')) {
        const attempts = (record.failed_attempts || 0) + 1;
        const patch: any = { failed_attempts: attempts };
        if (attempts >= MAX_FAILED) {
          patch.locked_until = new Date(Date.now() + LOCK_MINUTES * 60000).toISOString();
          patch.failed_attempts = 0;
        }
        await base44.asServiceRole.entities.LoginCode.update(record.id, patch);
        return Response.json({ valid: false, reason: 'invalid' });
      }

      // Success: the used code is consumed and replaced with a brand new one.
      await base44.asServiceRole.entities.LoginCode.update(record.id, {
        code: generateLoginCode(),
        status: 'active',
        issued_at: new Date().toISOString(),
        used_at: new Date().toISOString(),
        used_count: (record.used_count || 0) + 1,
        failed_attempts: 0,
        locked_until: '',
      });

      return Response.json({ valid: true, email });
    }

    // ── Admin actions ──────────────────────────────────────────────────────
    const user = await base44.auth
      .me()
      .catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'list') {
      const codes = await base44.asServiceRole.entities.LoginCode.list('-created_date', 500);
      const users = await base44.entities.User.list();
      return Response.json({
        codes,
        users: (users || []).map((u: any) => ({
          email: u.email,
          full_name: u.full_name || '',
          role: u.role || 'user',
          created_date: u.created_date,
        })),
      });
    }

    if (action === 'rotate' || action === 'create') {
      if (!email) return Response.json({ error: 'email is required' }, { status: 400 });
      const code = generateLoginCode();
      const now = new Date().toISOString();
      const { items } = await base44.asServiceRole.entities.LoginCode.filter(
        { user_email: email },
        { limit: 1 }
      );
      const existing = items[0];
      if (existing) {
        await base44.asServiceRole.entities.LoginCode.update(existing.id, {
          code,
          status: 'active',
          issued_at: now,
          failed_attempts: 0,
          locked_until: '',
        });
        return Response.json({ email, code, created: false });
      }
      const created = await base44.asServiceRole.entities.LoginCode.create({
        user_email: email,
        code,
        status: 'active',
        issued_at: now,
        used_count: 0,
        failed_attempts: 0,
      });
      return Response.json({ email, code: created.code, created: true });
    }

    if (action === 'setStatus') {
      if (!email) return Response.json({ error: 'email is required' }, { status: 400 });
      const status = body?.status === 'revoked' ? 'revoked' : 'active';
      const { items } = await base44.asServiceRole.entities.LoginCode.filter(
        { user_email: email },
        { limit: 1 }
      );
      if (!items[0]) return Response.json({ error: 'Not found' }, { status: 404 });
      await base44.asServiceRole.entities.LoginCode.update(items[0].id, { status });
      return Response.json({ email, status });
    }

    // Create a code for every account that doesn't have one yet (existing and
    // newly registered accounts alike).
    if (action === 'ensureAll') {
      const users = await base44.entities.User.list();
      const codes = await base44.asServiceRole.entities.LoginCode.list('-created_date', 1000);
      const have = new Set((codes || []).map((c: any) => String(c.user_email || '').toLowerCase()));
      const now = new Date().toISOString();
      const missing = (users || [])
        .map((u: any) => String(u.email || '').toLowerCase())
        .filter((mail: string) => mail && !have.has(mail))
        .map((mail: string) => ({
          user_email: mail,
          code: generateLoginCode(),
          status: 'active',
          issued_at: now,
          used_count: 0,
          failed_attempts: 0,
        }));
      if (missing.length) {
        await base44.asServiceRole.entities.LoginCode.bulkCreate(missing);
      }
      return Response.json({ created: missing.length });
    }

    if (action === 'meta') {
      return Response.json({ codeLength: CODE_LENGTH });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error: any) {
    return Response.json({ error: error?.message || 'Login code request failed' }, { status: 500 });
  }
}