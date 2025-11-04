const NEWS_URL_PATTERNS = {
  newsDomains: [
    'news', 'article', 'post', 'stories', 'press', 'media',
    'newsroom', 'wire', 'bulletin', 'journal', 'magazine', 'insights',
    'updates', 'announcements', 'reports',
  ],
  articlePaths: [
    '/news/', '/article/', '/blog/', '/post/', '/story/', '/stories/',
    '/press/', '/press-release/', '/announcement/', '/update/', '/insight/',
    '/report/', '/analysis/', '/opinion/', '/feature/', '/coverage/',
    '/{year}/{month}/', '/{year}-{month}-', '/20',
  ],
  excludePatterns: [
    'wikipedia.org/wiki/',
    '/product/', '/platform/', '/pricing/', '/plans/', '/blog/',
    '/about/', '/about-us/', '/company/', '/contact/',
    '/demo/', '/trial/', '/signup/', '/login/', '/register/',
    '/careers/', '/jobs/', '/team/',
    '/solutions/', '/services/', '/features/',
    '/help/', '/support/', '/docs/', '/documentation/',
    '/terms/', '/privacy/', '/legal/',
    '/events/', '/webinar/', '/conference/',
    '/category/', '/tag/', '/search/',
    '/home', '/index', 'homepage',
    '.pdf', '.doc', '.ppt',
  ],
  trustedNewsSources: [
    'reuters.com', 'bloomberg.com', 'wsj.com', 'ft.com', 'forbes.com',
    'techcrunch.com', 'venturebeat.com', 'theverge.com', 'wired.com',
    'businessinsider.com', 'cnbc.com', 'fortune.com', 'inc.com',
    'entrepreneur.com', 'fastcompany.com', 'adweek.com', 'marketingweek.com',
    'digiday.com', 'retaildive.com', 'ecommercetimes.com', 'digitalcommerce360.com',
    'pymnts.com', 'chainstoreage.com', 'modernretail.co', 'glossy.co',
    'newsfile.com', 'prnewswire.com', 'businesswire.com', 'globenewswire.com',
  ],
};

const isLikelyNewsArticle = (url) => {
  if (!url) return false;

  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname.toLowerCase();
    const path = urlObj.pathname.toLowerCase();
    const fullUrl = url.toLowerCase();

    if (NEWS_URL_PATTERNS.trustedNewsSources.some((source) => domain.includes(source))) {
      return true;
    }

    if (NEWS_URL_PATTERNS.excludePatterns.some((pattern) => fullUrl.includes(pattern))) {
      return false;
    }

    const hasNewsDomain = NEWS_URL_PATTERNS.newsDomains.some((pattern) => domain.includes(pattern));

    const hasArticlePath = NEWS_URL_PATTERNS.articlePaths.some((pattern) => {
      if (pattern.includes('{year}')) {
        return /\/(20\d{2})\/(0?\d{1,2})\//.test(path) || /\/(20\d{2})-(0?\d{1,2})-/.test(path);
      }
      return path.includes(pattern);
    });

    const hasDateInUrl = /\/(20\d{2})[/-](0?\d{1,2})[/-]/.test(fullUrl);

    return hasNewsDomain || hasArticlePath || hasDateInUrl;
  } catch (_error) {
    return false;
  }
};

module.exports = {
  NEWS_URL_PATTERNS,
  isLikelyNewsArticle,
};
