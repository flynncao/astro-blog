// Only used at build time. A post can match several interests.
const interestTags = {
  technical: new Set([
    'tech',
    'frontend',
    'webdev',
    'css',
    'sass',
    'scss',
    'font',
    'browser-ext',
    'browser',
    'vue',
    'vue3',
    'javascript',
    'typescript',
    'node',
    'esm',
    'jest',
    'unit-test',
    'python',
    'powershell',
    'bash',
    'linux',
    'path',
    'path resolution',
    '路径解析',
    'nlp',
    'llms',
    '大语言模型',
    'transformers',
    'architecture',
    '架构',
    'self-hosting',
    'image-hosting',
    '私有云',
    'gfw',
    'vpn',
    'cloud-service',
    '云服务',
    '软件',
  ]),
  acg: new Set(['acg', 'acgn', 'anime', 'manga', '二次元', '动漫', '漫画']),
  language: new Set([
    'english',
    '词汇',
    'language-learning',
    '语言学习',
    '语言',
    '英语',
    '外语',
    'japanese',
    '日语',
    'translation',
    '翻译',
  ]),
}

export function getPostFilters(tags: string[]) {
  const normalized = tags.map(tag => tag.trim().toLowerCase())
  const interests = Object.entries(interestTags)
    .filter(([, members]) => normalized.some(tag => members.has(tag)))
    .map(([interest]) => interest)

  // Keep exact tags (including spaces and case) separate from interest names.
  return [...interests, ...tags.map(tag => `tag:${tag}`)]
}
