import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { sameOriginGuard } from '../../shared/sameOrigin.ts';
import { buildOutlinePrompt, buildChapterPrompt, OUTLINE_SCHEMA } from '../../shared/bookCreatorPrompts.ts';

// Custom Book Creator generation steps (public page). Two narrow actions —
// outline and one chapter — so the client can stream per-chapter progress
// while every generation prompt is built server-side.
//
// Unverified accounts get 300 book pages per calendar month; verified
// (blue check) accounts are unlimited. A book reserves its page target when
// the outline is generated, so the allowance can't be bypassed from the client.
const FREE_MONTHLY_PAGES = 300;
const WORDS_PER_PAGE = 280;

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

async function isVerifiedAccount(base44, email) {
  const [profiles, manual] = await Promise.all([
    base44.asServiceRole.entities.UserProfile.filter({ user_email: email }).catch(() => []),
    base44.asServiceRole.entities.VerifiedUser.filter({ user_email: email }).catch(() => []),
  ]);
  const profile = profiles[0];
  const diditVerified = !!profile && (profile.is_verified === true || profile.verification_status === 'approved');
  return diditVerified || manual.length > 0;
}

async function readUsage(base44, email) {
  const rows = await base44.asServiceRole.entities.BookCreatorUsage
    .filter({ user_email: email, month: currentMonth() })
    .catch(() => []);
  return { id: rows[0]?.id, used: rows[0]?.pages_used || 0, books: rows[0]?.books_created || 0 };
}

function quotaSummary(verified, used) {
  return {
    verified,
    limit: FREE_MONTHLY_PAGES,
    used,
    remaining: verified ? null : Math.max(0, FREE_MONTHLY_PAGES - used),
    month: currentMonth(),
  };
}

async function chargePages(base44, email, usage, pages) {
  if (usage.id) {
    await base44.asServiceRole.entities.BookCreatorUsage.update(usage.id, {
      pages_used: usage.used + pages,
      books_created: usage.books + 1,
    });
  } else {
    await base44.asServiceRole.entities.BookCreatorUsage.create({
      user_email: email,
      month: currentMonth(),
      pages_used: pages,
      books_created: 1,
    });
  }
}

export default async function (req) {
  try {
    const guard = sameOriginGuard(req);
    if (guard) return guard;
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { action, spec } = body || {};

    let user = null;
    try { user = await base44.auth.me(); } catch (e) { user = null; }
    const email = user?.email || '';

    // Allowance lookup for the page — readable before generating anything.
    if (action === 'quota') {
      if (!email) return Response.json({ ...quotaSummary(false, 0), requires_login: true });
      const verified = await isVerifiedAccount(base44, email);
      const usage = await readUsage(base44, email);
      return Response.json(quotaSummary(verified, usage.used));
    }

    if (!email) return Response.json({ error: 'Please sign in to create a book.' }, { status: 401 });
    if (!spec || !spec.title) return Response.json({ error: 'spec is required' }, { status: 400 });

    const verified = await isVerifiedAccount(base44, email);

    if (action === 'outline') {
      const chapterCount = Number(body.chapter_count) || 5;
      const wordsPerChapter = Number(body.words_per_chapter) || 2500;
      const bookPages = Math.max(1, Math.round((chapterCount * wordsPerChapter) / WORDS_PER_PAGE));

      const usage = await readUsage(base44, email);
      if (!verified && usage.used + bookPages > FREE_MONTHLY_PAGES) {
        const left = Math.max(0, FREE_MONTHLY_PAGES - usage.used);
        return Response.json({
          quota_exceeded: true,
          error: `This book needs ${bookPages} pages and you have ${left} of your ${FREE_MONTHLY_PAGES} free pages left this month. Verified accounts get unlimited pages.`,
          quota: quotaSummary(verified, usage.used),
        });
      }

      const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: buildOutlinePrompt(spec, chapterCount, wordsPerChapter),
        response_json_schema: OUTLINE_SCHEMA,
      });
      const chapters = result?.chapters || [];

      // Charge only once the outline actually succeeded, so a failed call
      // never eats the user's monthly pages.
      const usedAfter = verified ? usage.used : usage.used + (chapters.length > 0 ? bookPages : 0);
      if (!verified && chapters.length > 0) await chargePages(base44, email, usage, bookPages);

      return Response.json({ chapters, quota: quotaSummary(verified, usedAfter) });
    }

    if (action === 'chapter') {
      const { chapter, num, total, words_per_chapter, prev_ending } = body || {};
      if (!chapter || !chapter.title || !chapter.summary) {
        return Response.json({ error: 'chapter is required' }, { status: 400 });
      }
      const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: buildChapterPrompt(spec, chapter, Number(num) || 1, Number(total) || 1, Number(words_per_chapter) || 2500, prev_ending || ''),
      });
      return Response.json({ text: typeof result === 'string' ? result : String(result) });
    }

    return Response.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}