import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { requirePage } from '../middleware/pageAccess';
import { translationRateLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import { getCatalog, getPublishedCourse, listPublishedCourses } from '../controllers/contentController';
import { courseSlugParamSchema, publicCoursesQuerySchema } from '../validators/contentValidators';
import { serveContentImage } from '../controllers/adminClassController';
import { classChapterParamSchema, classSubjectParamSchema, contentImageParamSchema, slugParamSchema } from '../validators/classValidators';
import { publicChapter, publicClassCurriculum, publicClassSchedule, publicClassSubject } from '../controllers/adminCurriculumController';
import { publicManualCourse, publicManualCourses } from '../controllers/adminManualCourseController';
import { publicArticle, publicArticleHindi, publicKnowledge } from '../controllers/knowledgeController';
import { publicArticleParamSchema, publicArticlesQuerySchema } from '../validators/knowledgeValidators';
import { publicScheduleQuerySchema } from '../validators/scheduleValidators';
import { publicManualCourseParamSchema, publicManualCoursesParamSchema } from '../validators/manualCourseValidators';

const router = Router();

// requirePage: what a page hidden in Admin → Manage Pages would show is refused here too. The class
// curriculum and schedule stay open: the public home page's class picker reads them.

// Public: the home page reads it signed out. Holds no private data.
router.get('/catalog', getCatalog);
// Public: pictures administrators uploaded for classes (shown on the home page signed out).
router.get('/images/:name', validate({ params: contentImageParamSchema }), serveContentImage);
// Public: a published, visible class with its subjects and chapters (no quiz answers).
router.get('/classes/:slug/curriculum', validate({ params: slugParamSchema, query: publicScheduleQuerySchema }), publicClassCurriculum);
// Public: which academic years and months of that class have published content (counts only).
router.get('/classes/:slug/schedule', validate({ params: slugParamSchema }), publicClassSchedule);
// Public: one subject of such a class (checked to belong to it), with its chapters (no quiz answers).
router.get('/classes/:slug/subjects/:subject', requirePage('classes'), validate({ params: classSubjectParamSchema, query: publicScheduleQuerySchema }), publicClassSubject);
// Public: one chapter of it in full — lessons with their questions and practice; the quiz without answers.
router.get('/classes/:slug/subjects/:subject/chapters/:chapter', requirePage('classes'), validate({ params: classChapterParamSchema }), publicChapter);
// Public: that subject's published, visible manual courses, and one of them (published chapters and lessons only).
router.get('/classes/:slug/subjects/:subject/manual-courses', requirePage('classes'), validate({ params: publicManualCoursesParamSchema }), publicManualCourses);
router.get('/classes/:slug/subjects/:subject/manual-courses/:course', requirePage('classes'), validate({ params: publicManualCourseParamSchema }), publicManualCourse);

// Signed-in users of 18 and over: the Knowledge Hub (/knowledge) — only published, enabled articles in enabled categories.
router.get('/knowledge', requireAuth, requirePage('knowledge'), validate({ query: publicArticlesQuerySchema }), publicKnowledge);
router.get('/knowledge/articles/:slug', requireAuth, requirePage('knowledge'), validate({ params: publicArticleParamSchema }), publicArticle);
// Its description in Hindi — translated once, when the first reader asks, then kept.
router.post('/knowledge/articles/:slug/hindi', requireAuth, requirePage('knowledge'), translationRateLimiter, validate({ params: publicArticleParamSchema }), publicArticleHindi);

// Courses are for signed-in users.
router.get('/courses', requireAuth, requirePage('courses'), validate({ query: publicCoursesQuerySchema }), listPublishedCourses);
router.get('/courses/:slug', requireAuth, requirePage('courses'), validate({ params: courseSlugParamSchema }), getPublishedCourse);

export default router;
