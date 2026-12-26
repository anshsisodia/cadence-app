import { prisma } from '../lib/prisma.js';

export function getTodayDateString(timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export async function awardXpAndStreak(params: {
  userId: string;
  xpAmount: number;
  minutesPracticed?: number;
  source: string;
  refId?: string;
  note?: string;
}): Promise<{ newTotalXp: number; currentStreak: number; unlockedAchievements: string[] }> {
  const profile = await prisma.userProfile.findUnique({ where: { userId: params.userId } });
  const dateStr = getTodayDateString(profile?.timezone ?? 'Asia/Kolkata');
  const mins = Math.max(0, Math.round(params.minutesPracticed ?? 0));
  const dailyTarget = profile?.dailyTargetMinutes ?? 15;

  const existingDay = await prisma.dailyStreak.findUnique({
    where: { userId_date: { userId: params.userId, date: dateStr } },
  });

  const nextMinutes = (existingDay?.minutesPracticed ?? 0) + mins;
  const nextXp = (existingDay?.xpEarned ?? 0) + params.xpAmount;

  await prisma.dailyStreak.upsert({
    where: { userId_date: { userId: params.userId, date: dateStr } },
    update: {
      minutesPracticed: nextMinutes,
      xpEarned: nextXp,
      goalMet: nextMinutes >= dailyTarget || nextXp >= 30,
    },
    create: {
      userId: params.userId,
      date: dateStr,
      minutesPracticed: nextMinutes,
      xpEarned: nextXp,
      goalMet: nextMinutes >= dailyTarget || nextXp >= 30,
    },
  });

  await prisma.xPTransaction.create({
    data: {
      userId: params.userId,
      amount: params.xpAmount,
      source: params.source,
      refId: params.refId ?? null,
      note: params.note ?? null,
    },
  });

  // Compute current consecutive streak from DailyStreak dates
  const recent = await prisma.dailyStreak.findMany({
    where: { userId: params.userId },
    orderBy: { date: 'desc' },
    take: 90,
  });
  let streak = 0;
  if (recent.length > 0) {
    const todayDate = new Date(`${dateStr}T00:00:00Z`);
    const dateSet = new Set(recent.map((r) => r.date));
    const cursor = new Date(todayDate);
    while (dateSet.has(cursor.toISOString().slice(0, 10))) {
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
  }

  const updatedProfile = await prisma.userProfile.update({
    where: { userId: params.userId },
    data: {
      totalXp: { increment: params.xpAmount },
      totalSpeakingMinutes: { increment: mins },
      currentStreak: streak,
      longestStreak: Math.max(profile?.longestStreak ?? 0, streak),
    },
  });

  const unlocked = await evaluateAchievements(params.userId, updatedProfile.totalXp, streak);
  return {
    newTotalXp: updatedProfile.totalXp,
    currentStreak: streak,
    unlockedAchievements: unlocked,
  };
}

export async function evaluateAchievements(
  userId: string,
  totalXp: number,
  currentStreak: number,
): Promise<string[]> {
  const [all, existing, sessionsCount, grammarDone, savedWordsCount, roleplayCount, ieltsCount, masteredMistakes, topClarity] =
    await Promise.all([
      prisma.achievement.findMany(),
      prisma.userAchievement.findMany({ where: { userId }, select: { achievementId: true } }),
      prisma.speakingSession.count({ where: { userId } }),
      prisma.lessonProgress.count({ where: { userId, status: 'COMPLETED' } }),
      prisma.savedWord.count({ where: { userId } }),
      prisma.speakingSession.count({ where: { userId, sessionType: 'ROLEPLAY' } }),
      prisma.iELTSAttempt.count({ where: { userId } }),
      prisma.grammarMistake.count({ where: { userId, isMastered: true } }),
      prisma.speechAssessment.aggregate({
        where: { speakingSession: { userId } },
        _max: { clarityScore: true },
      }),
    ]);

  const unlockedSet = new Set(existing.map((e) => e.achievementId));
  const newlyUnlocked: string[] = [];

  for (const ach of all) {
    if (unlockedSet.has(ach.id)) continue;
    let met = false;
    switch (ach.code) {
      case 'first-session':
        met = sessionsCount >= 1;
        break;
      case 'streak-3':
        met = currentStreak >= 3;
        break;
      case 'streak-7':
        met = currentStreak >= 7;
        break;
      case 'streak-30':
        met = currentStreak >= 30;
        break;
      case 'grammar-5':
        met = grammarDone >= 5;
        break;
      case 'grammar-10':
        met = grammarDone >= 10;
        break;
      case 'vocab-10':
        met = savedWordsCount >= 10;
        break;
      case 'roleplay-3':
        met = roleplayCount >= 3;
        break;
      case 'ielts-first':
        met = ieltsCount >= 1;
        break;
      case 'clarity-85':
        met = (topClarity._max.clarityScore ?? 0) >= 85;
        break;
      case 'xp-500':
        met = totalXp >= 500;
        break;
      case 'mistake-fixer':
        met = masteredMistakes >= 5;
        break;
    }

    if (met) {
      await prisma.userAchievement.create({
        data: { userId, achievementId: ach.id },
      });
      await prisma.notification.create({
        data: {
          userId,
          type: 'ACHIEVEMENT',
          title: `Badge Unlocked: ${ach.title}`,
          body: ach.description,
        },
      });
      newlyUnlocked.push(ach.title);
    }
  }

  return newlyUnlocked;
}
