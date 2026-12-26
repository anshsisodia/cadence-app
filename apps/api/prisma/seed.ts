import { PrismaClient, GrammarCategory, Difficulty, LessonCategory, EnglishLevel, UserRole, EnglishAccent, PlanTier, SubscriptionStatus, ContentStatus } from '@prisma/client';
import { randomBytes, scryptSync } from 'node:crypto';

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function seedUsers() {
  const isProd = process.env.NODE_ENV === 'production';
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'admin@cadence.local';
  const demoEmail = process.env.SEED_DEMO_EMAIL || 'learner@cadence.local';
  const adminPass = process.env.SEED_ADMIN_PASSWORD || (isProd ? '' : 'AdminChangeMe123!');
  const demoPass = process.env.SEED_DEMO_PASSWORD || (isProd ? '' : 'LearnerPass123!');

  if (!adminPass || !demoPass) {
    throw new Error(
      'SEED_ADMIN_PASSWORD and SEED_DEMO_PASSWORD must be explicitly set when NODE_ENV=production.',
    );
  }

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: hashPassword(adminPass),
      role: UserRole.ADMIN,
      emailVerified: true,
      profile: {
        create: {
          fullName: 'Cadence Admin',
          nativeLanguage: 'English',
          preferredAccent: EnglishAccent.NEUTRAL,
          currentLevel: EnglishLevel.C2,
          dailyTargetMinutes: 20,
          onboardingCompleted: true,
          onboardingStep: 11,
        },
      },
      subscription: {
        create: {
          planTier: PlanTier.PREMIUM,
          status: SubscriptionStatus.ACTIVE,
        },
      },
    },
  });

  const learner = await prisma.user.upsert({
    where: { email: demoEmail },
    update: {},
    create: {
      email: demoEmail,
      passwordHash: hashPassword(demoPass),
      role: UserRole.USER,
      emailVerified: true,
      profile: {
        create: {
          fullName: 'Aarav Sharma',
          nativeLanguage: 'Hindi',
          timezone: 'Asia/Kolkata',
          preferredAccent: EnglishAccent.INDIAN,
          currentLevel: EnglishLevel.B1,
          dailyTargetMinutes: 15,
          difficulties: ['Fluency under pressure', 'Tenses & prepositions', 'Filler words'],
          careerGoal: 'Lead engineering interviews and present clearly in global meetings',
          personalGoal: 'Speak English naturally without translating in my head',
          onboardingCompleted: true,
          onboardingStep: 11,
          totalSpeakingMinutes: 42,
          totalXp: 240,
          currentStreak: 3,
          longestStreak: 5,
        },
      },
      subscription: {
        create: {
          planTier: PlanTier.FREE,
          status: SubscriptionStatus.ACTIVE,
          usageDate: todayIso(),
        },
      },
      goals: {
        createMany: {
          data: [
            { code: 'fluency', label: 'Speaking Fluency', priority: 1 },
            { code: 'interviews', label: 'Job Interviews', priority: 2 },
            { code: 'grammar', label: 'Grammar Accuracy', priority: 3 },
          ],
          skipDuplicates: true,
        },
      },
    },
  });

  return { admin, learner };
}

async function seedCoursesAndLessons() {
  const grammarCourse = await prisma.course.upsert({
    where: { slug: 'grammar-academy' },
    update: {},
    create: {
      slug: 'grammar-academy',
      title: 'Grammar Academy',
      description: 'Master all 10 essential English grammar pillars with crystal-clear rules, real speaking examples, and interactive assessments.',
      category: LessonCategory.GRAMMAR,
      level: EnglishLevel.B1,
      estimatedHours: 8,
      orderIndex: 1,
      status: ContentStatus.PUBLISHED,
      isPremium: false,
    },
  });

  const interviewCourse = await prisma.course.upsert({
    where: { slug: 'professional-communication' },
    update: {},
    create: {
      slug: 'professional-communication',
      title: 'Professional Communication & Interviews',
      description: 'Deliver crisp updates, handle executive Q&A, and shine in HR and technical interviews.',
      category: LessonCategory.INTERVIEW,
      level: EnglishLevel.B2,
      estimatedHours: 5,
      orderIndex: 2,
      status: ContentStatus.PUBLISHED,
      isPremium: true,
    },
  });

  const lessonsData: Array<{
    slug: string;
    courseId: string;
    title: string;
    description: string;
    grammarCategory?: GrammarCategory;
    difficulty: Difficulty;
    orderIndex: number;
    xpReward: number;
    isPremium?: boolean;
    explanation: string;
    examples: Array<{ correct: string; incorrect?: string; note: string }>;
    exercises: Array<{ id: string; type: string; question: string; options?: string[]; answer: string; explanation: string }>;
  }> = [
    {
      slug: 'grammar-tenses-present-perfect',
      courseId: grammarCourse.id,
      title: 'Tenses: Since vs. For & Present Perfect',
      description: 'Stop confusing ongoing states with present continuous.',
      grammarCategory: GrammarCategory.TENSES,
      difficulty: Difficulty.BEGINNER,
      orderIndex: 1,
      xpReward: 30,
      explanation: 'Use the **present perfect (have/has + V3)** or **present perfect continuous (have/has been + V-ing)** for actions that started in the past and continue now. Use **for** with durations (three years, two hours) and **since** with starting points (2022, Monday).',
      examples: [
        { incorrect: 'I am working here since three years.', correct: 'I have been working here for three years.', note: 'Use "have been working" + "for" with a duration.' },
        { correct: 'She has lived in Bengaluru since 2021.', note: '"Since" pairs with a specific point in time.' },
      ],
      exercises: [
        { id: 't1', type: 'mcq', question: 'Choose the correct sentence:', options: ['I am knowing him since college.', 'I have known him since college.', 'I know him for college.', 'I knew him since 5 years.'], answer: 'I have known him since college.', explanation: 'State verbs like "know" take present perfect with "since" + starting point.' },
        { id: 't2', type: 'mcq', question: 'We have been building this product ___ six months.', options: ['since', 'for', 'from', 'during'], answer: 'for', explanation: '"Six months" is a duration, so use "for".' },
        { id: 't3', type: 'fill', question: 'Complete: She ___ (work) here since January.', answer: 'has worked', explanation: 'Third-person singular uses "has worked" or "has been working".' },
      ],
    },
    {
      slug: 'grammar-articles-a-an-the',
      courseId: grammarCourse.id,
      title: 'Articles: A, An, and The',
      description: 'Sound natural by using definite and indefinite articles accurately.',
      grammarCategory: GrammarCategory.ARTICLES,
      difficulty: Difficulty.BEGINNER,
      orderIndex: 2,
      xpReward: 25,
      explanation: 'Use **a/an** when mentioning a singular countable noun for the first time (based on **sound**, not spelling: *an hour*, *a university*). Use **the** when both speaker and listener know which specific item you mean.',
      examples: [
        { incorrect: 'I have meeting with an CEO.', correct: 'I have a meeting with the CEO.', note: 'Singular countable "meeting" needs "a"; unique role "CEO" takes "the".' },
        { correct: 'It was an honest mistake that taught me a lot.', note: '"Honest" begins with a vowel sound.' },
      ],
      exercises: [
        { id: 'a1', type: 'mcq', question: 'She gave ___ honest answer during the interview.', options: ['a', 'an', 'the', 'no article'], answer: 'an', explanation: 'The "h" in "honest" is silent, so it starts with a vowel sound.' },
        { id: 'a2', type: 'mcq', question: 'He graduated from ___ university in Pune.', options: ['a', 'an', 'the', 'no article'], answer: 'a', explanation: '"University" starts with the consonant sound /juː/.' },
      ],
    },
    {
      slug: 'grammar-prepositions-time-place',
      courseId: grammarCourse.id,
      title: 'Prepositions: In, On, At & Common Verbs',
      description: 'Fix the most frequent Indian and global ESL preposition slips.',
      grammarCategory: GrammarCategory.PREPOSITIONS,
      difficulty: Difficulty.BEGINNER,
      orderIndex: 3,
      xpReward: 25,
      explanation: 'Think of a pyramid: **at** for exact points (at 9 AM, at the station), **on** for days/surfaces (on Monday, on the screen), and **in** for months/years/enclosed spaces (in July, in Mumbai). Never add "about" after **discuss** or "to" after **inform**.',
      examples: [
        { incorrect: 'Let us discuss about the roadmap.', correct: 'Let us discuss the roadmap.', note: '"Discuss" is transitive—no "about".' },
        { correct: 'The call starts at 10 AM on Tuesday in the main room.', note: 'Exact time -> at, day -> on, room -> in.' },
      ],
      exercises: [
        { id: 'p1', type: 'mcq', question: 'Choose the natural sentence:', options: ['We discussed about the deadline.', 'We discussed the deadline.', 'We discussed on the deadline.', 'We discussed for the deadline.'], answer: 'We discussed the deadline.', explanation: 'Do not use "about" after "discuss".' },
        { id: 'p2', type: 'mcq', question: 'The sprint review is ___ Friday morning.', options: ['in', 'on', 'at', 'by'], answer: 'on', explanation: 'Use "on" for specific days and day+part combinations.' },
      ],
    },
    {
      slug: 'grammar-modals-politeness',
      courseId: grammarCourse.id,
      title: 'Modals: Could, Would, Should & Must',
      description: 'Sound diplomatic, confident, and precise in professional English.',
      grammarCategory: GrammarCategory.MODALS,
      difficulty: Difficulty.INTERMEDIATE,
      orderIndex: 4,
      xpReward: 30,
      explanation: 'Modal verbs modify tone. **Could you / Would you mind** sound far more courteous than **Can you / Do this**. Remember: modals are always followed by the bare infinitive (no "to", no "-s").',
      examples: [
        { incorrect: 'She can to lead the presentation.', correct: 'She can lead the presentation.', note: 'Never put "to" after modal verbs like can/could/should/must.' },
        { correct: 'Could we revisit this decision after we see the metrics?', note: 'Polite framing for meetings.' },
      ],
      exercises: [
        { id: 'm1', type: 'mcq', question: 'Which phrasing is most polite in a client meeting?', options: ['Give me the file now.', 'You must send the file.', 'Could you share the file when you have a moment?', 'Send me file quickly.'], answer: 'Could you share the file when you have a moment?', explanation: '"Could you" softens requests professionally.' },
        { id: 'm2', type: 'mcq', question: 'You ___ double-check the data before pitching.', options: ['should', 'should to', 'shoulds', 'shoulding'], answer: 'should', explanation: 'Modal + base verb with no "to".' },
      ],
    },
    {
      slug: 'grammar-active-passive',
      courseId: grammarCourse.id,
      title: 'Active & Passive Voice',
      description: 'Know when to sound direct (active) vs. diplomatic (passive).',
      grammarCategory: GrammarCategory.ACTIVE_PASSIVE,
      difficulty: Difficulty.INTERMEDIATE,
      orderIndex: 5,
      xpReward: 30,
      explanation: 'Prefer **active voice** for interviews and ownership (*"I reduced latency by 40%"*). Use **passive voice** when the action matters more than the actor or to avoid blaming someone (*"The report was delayed due to an API outage"*).',
      examples: [
        { correct: 'Active: Our team launched the app ahead of schedule.', note: 'Highlights ownership and energy.' },
        { correct: 'Passive: The issue has been resolved.', note: 'Focuses on outcome without blame.' },
      ],
      exercises: [
        { id: 'ap1', type: 'mcq', question: 'Convert to active: "The migration was completed by Maya."', options: ['Maya completed the migration.', 'Maya was completing the migration.', 'The migration completed Maya.', 'Maya has been completed.'], answer: 'Maya completed the migration.', explanation: 'Make the doer ("Maya") the subject.' },
      ],
    },
    {
      slug: 'grammar-direct-indirect',
      courseId: grammarCourse.id,
      title: 'Direct & Indirect (Reported) Speech',
      description: 'Summarize what teammates and clients said accurately.',
      grammarCategory: GrammarCategory.DIRECT_INDIRECT,
      difficulty: Difficulty.INTERMEDIATE,
      orderIndex: 6,
      xpReward: 30,
      explanation: 'When reporting past statements, shift tenses one step back (*"I am ready"* → *She said she was ready*), adjust pronouns, and shift time expressions (*tomorrow* → *the next day*).',
      examples: [
        { incorrect: 'He told me that he will send it yesterday.', correct: 'He told me that he would send it the next day.', note: '"will" shifts to "would" in reported speech.' },
      ],
      exercises: [
        { id: 'di1', type: 'mcq', question: 'Direct: "I am reviewing the PR." → Indirect:', options: ['He said he is reviewing yesterday.', 'He said he was reviewing the PR.', 'He told he was review the PR.', 'He says he reviewed.'], answer: 'He said he was reviewing the PR.', explanation: 'Present continuous shifts to past continuous.' },
      ],
    },
    {
      slug: 'grammar-subject-verb-agreement',
      courseId: grammarCourse.id,
      title: 'Subject-Verb Agreement',
      description: 'Avoid sneaky singular/plural mismatches in long sentences.',
      grammarCategory: GrammarCategory.SUBJECT_VERB_AGREEMENT,
      difficulty: Difficulty.BEGINNER,
      orderIndex: 7,
      xpReward: 25,
      explanation: 'Ignore intervening phrases between the subject and verb (*"The quality **of the recordings is** excellent"*). Indefinite pronouns like **everyone, each, neither, nobody** are singular!',
      examples: [
        { incorrect: 'Everyone have their own opinion.', correct: 'Everyone has their own opinion.', note: '"Everyone" always takes a singular verb.' },
        { correct: 'The list of interview questions is ready.', note: 'Head subject is "list" (singular).' },
      ],
      exercises: [
        { id: 'sv1', type: 'mcq', question: 'Choose the correct verb: Neither of the options ___ ideal.', options: ['are', 'is', 'were', 'have'], answer: 'is', explanation: '"Neither" refers to one at a time, so it takes singular "is".' },
      ],
    },
    {
      slug: 'grammar-sentence-construction',
      courseId: grammarCourse.id,
      title: 'Sentence Construction & Flow',
      description: 'Turn choppy phrases and run-ons into crisp, impactful English.',
      grammarCategory: GrammarCategory.SENTENCE_CONSTRUCTION,
      difficulty: Difficulty.INTERMEDIATE,
      orderIndex: 8,
      xpReward: 30,
      explanation: 'Vary sentence length: pair one short anchor statement with one detail sentence joined by connectors (*however, therefore, as a result, while*). Keep spoken sentences under ~22 words so listeners follow effortlessly.',
      examples: [
        { incorrect: 'I tested the flow and it failed so I fixed it and then users liked it and retention went up.', correct: 'When our first test failed, I fixed the onboarding bottleneck. As a result, user retention improved significantly.', note: 'Breaks a breathless run-on into two clear beats.' },
      ],
      exercises: [
        { id: 'sc1', type: 'mcq', question: 'Which connector signals contrast?', options: ['Therefore', 'Moreover', 'However', 'Consequently'], answer: 'However', explanation: '"However" introduces a contrasting point.' },
      ],
    },
    {
      slug: 'grammar-conditionals',
      courseId: grammarCourse.id,
      title: 'Conditionals (Zero, 1st, 2nd & 3rd)',
      description: 'Express hypotheticals, plans, and lessons learned clearly.',
      grammarCategory: GrammarCategory.CONDITIONALS,
      difficulty: Difficulty.ADVANCED,
      orderIndex: 9,
      xpReward: 35,
      isPremium: true,
      explanation: '**1st conditional** (real future): *If we ship Friday, users will test it.* **2nd conditional** (hypothetical): *If I had more time, I would automate QA.* **3rd conditional** (past regret/lesson): *If we had tested earlier, we would have caught the bug.*',
      examples: [
        { incorrect: 'If I would have known, I would call you.', correct: 'If I had known, I would have called you.', note: 'Never put "would" inside the "if" clause.' },
      ],
      exercises: [
        { id: 'c1', type: 'mcq', question: 'Choose the correct 2nd conditional:', options: ['If I will be you, I accept.', 'If I were you, I would accept the offer.', 'If I am you, I accepted.', 'If I would be you, I accept.'], answer: 'If I were you, I would accept the offer.', explanation: 'Use "were" + "would + base verb" for hypothetical advice.' },
      ],
    },
    {
      slug: 'grammar-common-mistakes',
      courseId: grammarCourse.id,
      title: 'Top Common Spoken Mistakes',
      description: 'Rapid-fire fixes for everyday errors that lower confidence.',
      grammarCategory: GrammarCategory.COMMON_MISTAKES,
      difficulty: Difficulty.BEGINNER,
      orderIndex: 10,
      xpReward: 25,
      explanation: 'Watch out for redundant expressions (*revert back* → *reply*, *repeat again* → *repeat*, *pass out from college* → *graduate from college*, *myself Ravi* → *I am Ravi*).',
      examples: [
        { incorrect: 'Myself Priya, I am having 3 years experience.', correct: 'Hi, I am Priya. I have three years of experience.', note: 'Use "I am", not "myself", and "have" (state), not "am having".' },
        { incorrect: 'Please revert back at the earliest.', correct: 'Please reply as soon as possible.', note: '"Revert" already means return; drop "back".' },
      ],
      exercises: [
        { id: 'cm1', type: 'mcq', question: 'Choose the most natural introduction:', options: ['Myself Arjun from Delhi.', 'I am Arjun, based in Delhi.', 'Me Arjun belonging to Delhi.', 'I am having name Arjun.'], answer: 'I am Arjun, based in Delhi.', explanation: 'Avoid "myself" as a subject.' },
      ],
    },
    {
      slug: 'career-star-interviews',
      courseId: interviewCourse.id,
      title: 'Answering Behavioral Questions with STAR',
      description: 'Structure concise 90-second stories with measurable outcomes.',
      difficulty: Difficulty.INTERMEDIATE,
      orderIndex: 1,
      xpReward: 40,
      isPremium: true,
      explanation: 'Anchor every interview story with **Situation** (15s), **Task** (10s), **Action** (45s using "I"), and **Result** (20s with a number or concrete lesson).',
      examples: [
        { correct: 'When checkout drop-offs spiked 18%, I redesigned the payment step and cut errors in half within two sprints.', note: 'Clear action + measurable impact.' },
      ],
      exercises: [
        { id: 'st1', type: 'mcq', question: 'Which part of STAR should take the most time?', options: ['Situation', 'Task', 'Action', 'Small talk'], answer: 'Action', explanation: 'Interviewers hire you for the actions you personally took.' },
      ],
    },
  ];

  for (const lesson of lessonsData) {
    await prisma.lesson.upsert({
      where: { slug: lesson.slug },
      update: {},
      create: {
        courseId: lesson.courseId,
        slug: lesson.slug,
        title: lesson.title,
        description: lesson.description,
        grammarCategory: lesson.grammarCategory ?? null,
        difficulty: lesson.difficulty,
        orderIndex: lesson.orderIndex,
        xpReward: lesson.xpReward,
        isPremium: lesson.isPremium ?? false,
        explanation: lesson.explanation,
        examples: lesson.examples,
        exercises: lesson.exercises,
        status: ContentStatus.PUBLISHED,
      },
    });
  }
}

async function seedVocabulary() {
  const today = todayIso();
  const words = [
    { word: 'Articulate', phoneticIpa: '/ɑːrˈtɪkjələt/', partOfSpeech: 'adjective', meaning: 'Able to express thoughts and ideas clearly and fluently.', example: 'She delivered an articulate summary of the product roadmap.', synonyms: ['eloquent', 'clear', 'expressive'], antonyms: ['inarticulate', 'unclear'], difficulty: Difficulty.INTERMEDIATE, category: 'Communication', isDailyWord: true, dailyDate: today },
    { word: 'Concise', phoneticIpa: '/kənˈsaɪs/', partOfSpeech: 'adjective', meaning: 'Giving lots of information clearly in very few words.', example: 'Keep your standup update concise so everyone stays engaged.', synonyms: ['brief', 'succinct', 'crisp'], antonyms: ['wordy', 'rambling'], difficulty: Difficulty.INTERMEDIATE, category: 'Workplace' },
    { word: 'Resilient', phoneticIpa: '/rɪˈzɪljənt/', partOfSpeech: 'adjective', meaning: 'Able to recover quickly from difficulties or setbacks.', example: 'A resilient speaker pauses calmly after a mistake and moves on.', synonyms: ['adaptable', 'tough', 'strong'], antonyms: ['fragile', 'rigid'], difficulty: Difficulty.INTERMEDIATE, category: 'Mindset' },
    { word: 'Compelling', phoneticIpa: '/kəmˈpɛlɪŋ/', partOfSpeech: 'adjective', meaning: 'Evoking strong interest, attention, or conviction.', example: 'He made a compelling argument for launching in beta first.', synonyms: ['persuasive', 'convincing', 'engaging'], antonyms: ['weak', 'unconvincing'], difficulty: Difficulty.INTERMEDIATE, category: 'Persuasion' },
    { word: 'Nuanced', phoneticIpa: '/ˈnuːɑːnst/', partOfSpeech: 'adjective', meaning: 'Characterized by subtle shades of meaning or detail.', example: 'Her IELTS Part 3 answer offered a nuanced view on remote work.', synonyms: ['subtle', 'balanced', 'detailed'], antonyms: ['simplistic', 'blunt'], difficulty: Difficulty.ADVANCED, category: 'IELTS' },
    { word: 'Pragmatic', phoneticIpa: '/præɡˈmætɪk/', partOfSpeech: 'adjective', meaning: 'Dealing with things sensibly and realistically.', example: 'We took a pragmatic approach to hit the Friday release.', synonyms: ['practical', 'realistic', 'grounded'], antonyms: ['idealistic', 'impractical'], difficulty: Difficulty.ADVANCED, category: 'Workplace' },
    { word: 'Clarify', phoneticIpa: '/ˈklærɪfaɪ/', partOfSpeech: 'verb', meaning: 'Make a statement or situation less confused and easier to understand.', example: 'Could you clarify the timeline for the client review?', synonyms: ['explain', 'illuminate'], antonyms: ['confuse', 'obscure'], difficulty: Difficulty.BEGINNER, category: 'Communication' },
    { word: 'Momentum', phoneticIpa: '/moʊˈmɛntəm/', partOfSpeech: 'noun', meaning: 'The strength or force gained through continuous progress.', example: 'Ten minutes of daily speaking builds unstoppable momentum.', synonyms: ['impetus', 'drive', 'traction'], antonyms: ['stagnation'], difficulty: Difficulty.INTERMEDIATE, category: 'Mindset' },
    { word: 'Collaborate', phoneticIpa: '/kəˈlæbəreɪt/', partOfSpeech: 'verb', meaning: 'Work jointly on an activity or project.', example: 'Designers and engineers collaborate closely during discovery.', synonyms: ['cooperate', 'partner'], antonyms: ['compete', 'isolate'], difficulty: Difficulty.BEGINNER, category: 'Workplace' },
    { word: 'Mitigate', phoneticIpa: '/ˈmɪtɪɡeɪt/', partOfSpeech: 'verb', meaning: 'Make something less severe, serious, or painful.', example: 'Automated tests mitigate the risk of production regressions.', synonyms: ['reduce', 'alleviate', 'lessen'], antonyms: ['worsen', 'aggravate'], difficulty: Difficulty.ADVANCED, category: 'Workplace' },
    { word: 'Coherent', phoneticIpa: '/koʊˈhɪrənt/', partOfSpeech: 'adjective', meaning: 'Logical, consistent, and easy to follow.', example: 'Structure your story with transitions for a coherent answer.', synonyms: ['logical', 'orderly', 'consistent'], antonyms: ['disjointed', 'scattered'], difficulty: Difficulty.INTERMEDIATE, category: 'IELTS' },
    { word: 'Empathy', phoneticIpa: '/ˈɛmpəθi/', partOfSpeech: 'noun', meaning: 'The ability to understand and share the feelings of another.', example: 'Customer support calls require genuine empathy and clarity.', synonyms: ['understanding', 'compassion'], antonyms: ['indifference'], difficulty: Difficulty.BEGINNER, category: 'Communication' },
    { word: 'Feasible', phoneticIpa: '/ˈfiːzəbəl/', partOfSpeech: 'adjective', meaning: 'Possible to do easily or conveniently.', example: 'Shipping the core API this month is realistic and feasible.', synonyms: ['achievable', 'viable'], antonyms: ['impossible', 'unrealistic'], difficulty: Difficulty.INTERMEDIATE, category: 'Workplace' },
    { word: 'Substantial', phoneticIpa: '/səbˈstænʃəl/', partOfSpeech: 'adjective', meaning: 'Of considerable importance, size, or worth.', example: 'Regular feedback led to substantial gains in confidence.', synonyms: ['significant', 'considerable'], antonyms: ['minor', 'negligible'], difficulty: Difficulty.INTERMEDIATE, category: 'IELTS' },
    { word: 'Ambiguous', phoneticIpa: '/æmˈbɪɡjuəs/', partOfSpeech: 'adjective', meaning: 'Open to more than one interpretation; not having one obvious meaning.', example: 'Avoid ambiguous deadlines—name the exact date and time.', synonyms: ['vague', 'unclear'], antonyms: ['explicit', 'unambiguous'], difficulty: Difficulty.ADVANCED, category: 'Communication' },
    { word: 'Initiative', phoneticIpa: '/ɪˈnɪʃətɪv/', partOfSpeech: 'noun', meaning: 'The ability to assess and act independently before others do.', example: 'She took the initiative to mentor new interns.', synonyms: ['enterprise', 'proactiveness'], antonyms: ['passivity'], difficulty: Difficulty.INTERMEDIATE, category: 'Interviews' },
    { word: 'Negotiate', phoneticIpa: '/nɪˈɡoʊʃieɪt/', partOfSpeech: 'verb', meaning: 'Try to reach an agreement or compromise by discussion.', example: 'We negotiated a fair scope that protected quality.', synonyms: ['bargain', 'discuss', 'mediate'], antonyms: ['refuse'], difficulty: Difficulty.BEGINNER, category: 'Workplace' },
    { word: 'Eloquent', phoneticIpa: '/ˈɛləkwənt/', partOfSpeech: 'adjective', meaning: 'Fluent or persuasive in speaking or writing.', example: 'His closing remarks were both brief and eloquent.', synonyms: ['articulate', 'persuasive'], antonyms: ['halting', 'awkward'], difficulty: Difficulty.ADVANCED, category: 'Public Speaking' },
  ];

  for (const w of words) {
    await prisma.vocabularyWord.upsert({
      where: { word: w.word },
      update: { isDailyWord: w.isDailyWord ?? false, dailyDate: w.dailyDate ?? null },
      create: { ...w, status: ContentStatus.PUBLISHED },
    });
  }
}

async function seedRoleplays() {
  const scenarios = [
    { slug: 'job-interview', title: 'Job Interview', category: 'Interview', description: 'Answer role-specific questions with structured STAR stories and clear metrics.', userRole: 'Job Candidate', aiRole: 'Hiring Manager', openingPrompt: 'Welcome! Thanks for joining today. To kick us off, could you walk me through a project you are especially proud of?', systemGuidance: 'Ask realistic behavioral and technical follow-ups one question at a time. Stay encouraging and evaluate clarity.', keyObjectives: ['Deliver concise 60-90s answers', 'Quantify impact', 'Ask thoughtful closing questions'], usefulPhrases: ['To give you quick context...', 'The measurable outcome was...', 'What I learned from that experience...'], difficulty: Difficulty.INTERMEDIATE, estimatedMins: 10 },
    { slug: 'hr-interview', title: 'HR Screening Interview', category: 'Interview', description: 'Practice strengths, career transitions, culture fit, and salary expectations politely.', userRole: 'Candidate', aiRole: 'Senior Recruiter', openingPrompt: 'Hi there! It is great to meet you. Tell me a little about yourself and what excites you about this role.', systemGuidance: 'Focus on motivation, communication warmth, compensation diplomacy, and availability.', keyObjectives: ['Smooth self-introduction', 'Confident expectation framing'], usefulPhrases: ['I am particularly drawn to...', 'Based on my experience and market benchmarks...'], difficulty: Difficulty.BEGINNER, estimatedMins: 8 },
    { slug: 'office-meeting', title: 'Office Team Meeting', category: 'Workplace', description: 'Share progress updates, surface blockers, and align stakeholders cleanly.', userRole: 'Project Lead', aiRole: 'Cross-functional Stakeholder', openingPrompt: 'Good morning everyone! Can you give us a quick update on where the launch stands and flag any risks?', systemGuidance: 'Challenge timeline assumptions gently and ask for concrete next steps.', keyObjectives: ['State status upfront', 'Propose solutions for blockers'], usefulPhrases: ['At a high level, we are on track...', 'Here is the trade-off I recommend...'], difficulty: Difficulty.INTERMEDIATE, estimatedMins: 8 },
    { slug: 'executive-presentation', title: 'Executive Presentation', category: 'Public Speaking', description: 'Pitch a quarterly proposal and handle pointed Q&A without filler words.', userRole: 'Presenter', aiRole: 'VP of Product', openingPrompt: 'You have five minutes before the board joins. Walk me through your core recommendation and why now.', systemGuidance: 'Ask concise, high-level business questions about ROI, risks, and customer value.', keyObjectives: ['Lead with headline insight', 'Handle tough questions calmly'], usefulPhrases: ['The core takeaway is...', 'To answer your question directly...'], difficulty: Difficulty.ADVANCED, estimatedMins: 10, isPremium: true },
    { slug: 'public-speaking', title: 'Keynote & Public Speaking', category: 'Public Speaking', description: 'Practice energetic openings, pacing pauses, and memorable closings.', userRole: 'Keynote Speaker', aiRole: 'Audience Coach', openingPrompt: 'The stage is yours! Open your 2-minute talk on a topic you care deeply about.', systemGuidance: 'Respond like an engaged audience coach—ask probing follow-ups and note clarity.', keyObjectives: ['Strong hook', 'Deliberate pausing', 'Memorable closing'], usefulPhrases: ['Imagine for a moment...', 'Here is what actually changed everything...'], difficulty: Difficulty.ADVANCED, estimatedMins: 8, isPremium: true },
    { slug: 'customer-service', title: 'Customer Service Resolution', category: 'Workplace', description: 'De-escalate frustrated customers with empathy and clear resolutions.', userRole: 'Support Specialist', aiRole: 'Upset Customer', openingPrompt: 'I was charged twice for my subscription and nobody has fixed it since yesterday!', systemGuidance: 'Start politely frustrated and soften when the user shows empathy and gives clear steps.', keyObjectives: ['Acknowledge emotion first', 'Offer concrete resolution + ETA'], usefulPhrases: ['I completely understand how frustrating that is.', 'Here is exactly what I am doing right now...'], difficulty: Difficulty.INTERMEDIATE, estimatedMins: 7 },
    { slug: 'travel-airport', title: 'Travel & Airport Transit', category: 'Travel', description: 'Handle boarding gates, missed connections, customs, and directions naturally.', userRole: 'Traveler', aiRole: 'Airline Gate Agent', openingPrompt: 'Hello, welcome to the counter. Your connecting flight is delayed—how can I assist you today?', systemGuidance: 'Offer rebooking options with specific times and ask clarifying questions.', keyObjectives: ['State issue clearly', 'Confirm seat/gate details'], usefulPhrases: ['Could you check the next available flight?', 'Would my luggage transfer automatically?'], difficulty: Difficulty.BEGINNER, estimatedMins: 6 },
    { slug: 'hotel-checkin', title: 'Hotel Check-In', category: 'Travel', description: 'Check in, ask about amenities, request room upgrades, and solve minor issues.', userRole: 'Guest', aiRole: 'Front Desk Receptionist', openingPrompt: 'Good evening and welcome! May I have your name or reservation number, please?', systemGuidance: 'Conduct a warm realistic hotel check-in with breakfast, Wi-Fi, and room preference options.', keyObjectives: ['Polite requests', 'Ask clarifying questions'], usefulPhrases: ['Would it be possible to have a quiet room?', 'What time does breakfast wrap up?'], difficulty: Difficulty.BEGINNER, estimatedMins: 6 },
    { slug: 'restaurant-ordering', title: 'Restaurant Ordering', category: 'Everyday', description: 'Order smoothly, ask about dietary options, make small talk, and split the bill.', userRole: 'Diner', aiRole: 'Waiter', openingPrompt: 'Hi there! Ready to hear today’s specials, or can I start you off with something to drink?', systemGuidance: 'Recommend dishes naturally and check allergies or preferences.', keyObjectives: ['Natural polite phrasing', 'Dietary questions'], usefulPhrases: ['Could I ask what you recommend?', 'Could we have the bill when you get a chance?'], difficulty: Difficulty.BEGINNER, estimatedMins: 5 },
    { slug: 'business-negotiation', title: 'Business Negotiation', category: 'Workplace', description: 'Defend pricing, seek win-win compromises, and handle pushback professionally.', userRole: 'Agency Founder', aiRole: 'Procurement Director', openingPrompt: 'We love your proposal, honestly—but your annual quote is 20% above our approved budget.', systemGuidance: 'Push firmly yet fairly on price and scope; reward creative value-based compromises.', keyObjectives: ['Anchor value before price', 'Propose structured options'], usefulPhrases: ['Rather than reducing quality, we could phase...', 'If we commit annually, here is what I can offer...'], difficulty: Difficulty.ADVANCED, estimatedMins: 10, isPremium: true },
    { slug: 'group-discussion', title: 'Group Discussion (GD)', category: 'Academic', description: 'Enter discussions politely, build on others’ ideas, and summarize key takeaways.', userRole: 'Candidate', aiRole: 'GD Moderator & Peer', openingPrompt: 'Topic: Should remote work become the default for knowledge jobs? Share your opening stance.', systemGuidance: 'Present counterarguments politely and prompt the learner to synthesize viewpoints.', keyObjectives: ['Respectful disagreement', 'Balanced reasoning'], usefulPhrases: ['Building on that point...', 'While I see that side, I would also consider...'], difficulty: Difficulty.INTERMEDIATE, estimatedMins: 9 },
    { slug: 'college-admission', title: 'College Admission Interview', category: 'Academic', description: 'Articulate your academic story, curiosity, leadership, and future vision.', userRole: 'Applicant', aiRole: 'Admissions Officer', openingPrompt: 'Tell me about a moment outside the classroom that shaped how you think.', systemGuidance: 'Ask thoughtful reflective questions about curiosity, failure, and goals.', keyObjectives: ['Authentic storytelling', 'Clear future alignment'], usefulPhrases: ['That experience sparked my interest in...', 'I hope to contribute to the campus by...'], difficulty: Difficulty.INTERMEDIATE, estimatedMins: 9, isPremium: true },
    { slug: 'casual-conversation', title: 'Casual Coffee Conversation', category: 'Everyday', description: 'Build effortless small talk about hobbies, travel, books, and weekend plans.', userRole: 'Friend / Colleague', aiRole: 'New Colleague', openingPrompt: 'Hey! Grab a coffee—how has your week been treating you so far?', systemGuidance: 'Keep tone warm, relaxed, and curious. Ask natural follow-up questions.', keyObjectives: ['Warm natural rhythm', 'Keep conversation flowing'], usefulPhrases: ['It has been pretty eventful, actually...', 'What about you—have you checked out...'], difficulty: Difficulty.BEGINNER, estimatedMins: 6 },
  ];

  for (const s of scenarios) {
    await prisma.roleplayScenario.upsert({
      where: { slug: s.slug },
      update: {},
      create: { ...s, isPremium: s.isPremium ?? false, status: ContentStatus.PUBLISHED },
    });
  }
}

async function seedAchievements() {
  const achievements = [
    { code: 'first-session', title: 'First Words', description: 'Complete your first speaking session.', category: 'SPEAKING', icon: 'mic', xpReward: 50, targetValue: 1 },
    { code: 'streak-3', title: 'Three-Day Rhythm', description: 'Practice 3 consecutive days.', category: 'STREAK', icon: 'flame', xpReward: 60, targetValue: 3 },
    { code: 'streak-7', title: 'Weekly Momentum', description: 'Keep your streak alive for 7 days.', category: 'STREAK', icon: 'zap', xpReward: 120, targetValue: 7 },
    { code: 'streak-30', title: 'Unstoppable Month', description: 'Maintain a 30-day speaking streak.', category: 'STREAK', icon: 'crown', xpReward: 300, targetValue: 30 },
    { code: 'grammar-5', title: 'Grammar Builder', description: 'Complete 5 Grammar Academy lessons.', category: 'GRAMMAR', icon: 'book', xpReward: 100, targetValue: 5 },
    { code: 'grammar-10', title: 'Rule Master', description: 'Complete all 10 Grammar Academy categories.', category: 'GRAMMAR', icon: 'award', xpReward: 250, targetValue: 10 },
    { code: 'vocab-10', title: 'Word Collector', description: 'Save 10 words to your vocabulary deck.', category: 'VOCABULARY', icon: 'bookmark', xpReward: 75, targetValue: 10 },
    { code: 'roleplay-3', title: 'Stage Ready', description: 'Finish 3 real-life roleplay sessions.', category: 'SPEAKING', icon: 'users', xpReward: 100, targetValue: 3 },
    { code: 'ielts-first', title: 'Exam Explorer', description: 'Complete your first IELTS mock cue card.', category: 'IELTS', icon: 'target', xpReward: 100, targetValue: 1 },
    { code: 'clarity-85', title: 'Crystal Clear', description: 'Score 85+ Clarity in a speaking assessment.', category: 'SPEAKING', icon: 'sparkles', xpReward: 150, targetValue: 85 },
    { code: 'xp-500', title: 'Rising Speaker', description: 'Earn 500 total XP.', category: 'MILESTONE', icon: 'trending-up', xpReward: 100, targetValue: 500 },
    { code: 'mistake-fixer', title: 'Self-Corrector', description: 'Master 5 saved grammar mistakes.', category: 'GRAMMAR', icon: 'check-circle', xpReward: 90, targetValue: 5 },
  ];

  for (const a of achievements) {
    await prisma.achievement.upsert({
      where: { code: a.code },
      update: {},
      create: a,
    });
  }
}

async function main() {
  console.log('Seeding Cadence PostgreSQL database...');
  await seedUsers();
  await seedCoursesAndLessons();
  await seedVocabulary();
  await seedRoleplays();
  await seedAchievements();
  console.log('Seed completed cleanly.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
