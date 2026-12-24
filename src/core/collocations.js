/**
 * 纯函数固定搭配核心模块：
 * 1) 专升本 + 四级高频核心词与易混词内置离线搭配表（0 延迟、零幻觉）
 * 2) 常见屈折词形还原（-s / -es / -ies / -ed / -d / -ied / 双写 / -ing / -ly）
 * 3) 固定搭配文本解析与格式化（供手动编辑、CSV/JSON 导入、词条 phrases 兼容）
 */

export function normalizeCollocKey(word) {
  return String(word || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function splitPhraseAndZh(rawLine) {
  const line = String(rawLine || '').trim().replace(/^[-•*·\d.)、]+\s*/, '');
  if (!line) return null;

  // 优先匹配：英文短语 + 空白/分隔符 + 中文解释（或任意含汉字的释义）
  const cjkIdx = line.search(/[\u4e00-\u9fa5]/);
  if (cjkIdx > 0) {
    const phrase = line
      .slice(0, cjkIdx)
      .replace(/[\s\-—–:：|｜,，;；]+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    const zh = line
      .slice(cjkIdx)
      .replace(/^[\s\-—–:：|｜,，;；]+/, '')
      .trim();
    if (!phrase || !/[A-Za-z]/.test(phrase)) return null;
    return { phrase, zh };
  }

  // 支持英文短语 + | / — / : / tab 分隔
  const sep = line.match(/^([A-Za-z][A-Za-z0-9'’./()\- ]+?)\s*(?:\t|\||｜|—|–|:|：)\s*(.+)$/);
  if (sep) {
    return { phrase: sep[1].replace(/\s+/g, ' ').trim(), zh: sep[2].trim() };
  }

  // 纯英文短语
  if (/^[A-Za-z][A-Za-z0-9'’./()\- ]+$/.test(line)) {
    return { phrase: line.replace(/\s+/g, ' ').trim(), zh: '' };
  }
  return null;
}

/**
 * 解析固定搭配输入（支持字符串、{phrase, zh} 数组、字符串数组，按换行/分号/竖线分隔）
 * 自动按英文短语小写去重。
 */
export function parseCollocationInput(raw) {
  if (!raw) return [];
  const entries = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item) continue;
      if (typeof item === 'object' && item.phrase) {
        const phrase = String(item.phrase).replace(/\s+/g, ' ').trim();
        const zh = String(item.zh || item.meaning || '').trim();
        if (phrase) entries.push({ phrase, zh });
      } else {
        const parsed = splitPhraseAndZh(item);
        if (parsed) entries.push(parsed);
      }
    }
  } else {
    const lines = String(raw)
      .replace(/\\n/g, '\n')
      .split(/[\r\n;；]+/);
    for (const line of lines) {
      const parsed = splitPhraseAndZh(line);
      if (parsed) entries.push(parsed);
    }
  }

  const seen = new Set();
  const out = [];
  for (const it of entries) {
    const k = it.phrase.toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push({ phrase: it.phrase, zh: it.zh || '' });
  }
  return out;
}

/** 将固定搭配数组格式化为多行可编辑文本 */
export function formatCollocationLines(items) {
  return (Array.isArray(items) ? items : [])
    .filter((it) => it && it.phrase)
    .map((it) => (it.zh ? `${it.phrase} ${it.zh}` : it.phrase))
    .join('\n');
}

function p(phrase, zh) {
  return { phrase, zh };
}

/**
 * 内置专升本（ZSB）+ 四级高频核心词及易混词固定搭配库（420+ 词条）。
 * 每词精选 1–2 条最常考介词/动宾搭配 + 极简中文，帮助建立画面锚点、破除形近词串线。
 */
export const BUILTIN_COLLOCATIONS = {
  // === 高频易混组 & 考频王者 ===
  abandon: [p('abandon oneself to', '沉溺于'), p('abandon a plan', '放弃计划')],
  ability: [p('have the ability to', '有能力做'), p('beyond one\'s ability', '超出能力')],
  able: [p('be able to', '能够'), p('an able leader', '有能力的领导')],
  absent: [p('be absent from', '缺席'), p('absent-minded', '心不在焉的')],
  absorb: [p('be absorbed in', '全神贯注于'), p('absorb knowledge', '吸收知识')],
  abstract: [p('abstract idea', '抽象概念'), p('in the abstract', '抽象地')],
  abundant: [p('be abundant in', '富含'), p('abundant resources', '丰富资源')],
  abuse: [p('abuse power', '滥用权力'), p('drug abuse', '滥用药物')],
  academic: [p('academic research', '学术研究'), p('academic performance', '学业表现')],
  accept: [p('accept an offer', '接受提议'), p('widely accepted', '被广泛接受')],
  access: [p('have access to', '有机会使用'), p('easy access', '便捷通道')],
  accident: [p('by accident', '偶然'), p('traffic accident', '交通事故')],
  accommodate: [p('accommodate to', '适应'), p('accommodate guests', '招待客人')],
  accompany: [p('be accompanied by', '由…陪同'), p('accompany sb. to', '陪某人去')],
  accomplish: [p('accomplish a task', '完成任务'), p('accomplish a goal', '达成目标')],
  accord: [p('in accord with', '与…一致'), p('of one\'s own accord', '自愿地')],
  account: [p('account for', '解释；占比例'), p('take into account', '考虑')],
  accumulate: [p('accumulate wealth', '积累财富'), p('accumulate experience', '积累经验')],
  accurate: [p('be accurate in', '在…方面准确'), p('accurate data', '准确数据')],
  accuse: [p('accuse sb. of', '指控某人'), p('be accused of', '被控告')],
  accustom: [p('be accustomed to', '习惯于'), p('accustom oneself to', '使习惯于')],
  achieve: [p('achieve success', '取得成功'), p('achieve a goal', '实现目标')],
  acknowledge: [p('acknowledge defeat', '承认失败'), p('widely acknowledged', '公认的')],
  acquire: [p('acquire skills', '习得技能'), p('acquire knowledge', '获取知识')],
  adapt: [p('adapt to', '适应'), p('adapt A for B', '改编A用于B')],
  addict: [p('be addicted to', '沉迷于'), p('work addict', '工作狂')],
  adequate: [p('be adequate for', '足够应付'), p('adequate sleep', '充足睡眠')],
  adhere: [p('adhere to', '坚持；遵守'), p('adhere to rules', '遵守规则')],
  adjust: [p('adjust to', '适应'), p('adjust the plan', '调整计划')],
  admit: [p('admit doing', '承认做过'), p('be admitted to', '被录取')],
  adopt: [p('adopt a plan', '采纳计划'), p('adopt a child', '收养孩子')],
  advance: [p('in advance', '提前'), p('advance technology', '推进技术')],
  advantage: [p('take advantage of', '利用'), p('have an advantage over', '优于')],
  advocate: [p('advocate doing', '提倡做'), p('strongly advocate', '大力倡导')],
  adept: [p('be adept at', '擅长'), p('adept in English', '精通英语')],
  affect: [p('affect health', '影响健康'), p('deeply affected', '深受影响')],
  afford: [p('can afford to', '负担得起'), p('afford time', '抽得出时间')],
  agree: [p('agree with sb.', '同意某人'), p('agree on a plan', '就计划达成一致')],
  aim: [p('aim at', '瞄准；旨在'), p('aim to do', '力求做')],
  allow: [p('allow sb. to do', '允许某人做'), p('allow for', '考虑到')],
  alternative: [p('have no alternative', '别无选择'), p('alternative energy', '替代能源')],
  amateur: [p('amateur player', '业余选手'), p('amateur hobby', '业余爱好')],
  ambition: [p('full of ambition', '雄心勃勃'), p('realize ambition', '实现抱负')],
  amount: [p('amount to', '共计；等于'), p('a large amount of', '大量')],
  analyze: [p('analyze data', '分析数据'), p('analyze the cause', '分析原因')],
  announce: [p('announce a decision', '宣布决定'), p('announce that', '宣布…')],
  anxious: [p('be anxious about', '为…担忧'), p('be anxious to do', '渴望做')],
  apart: [p('apart from', '除…之外'), p('fall apart', '崩溃；解体')],
  apologize: [p('apologize to sb.', '向某人道歉'), p('apologize for', '因…道歉')],
  appeal: [p('appeal to', '吸引；呼吁'), p('make an appeal', '发出呼吁')],
  appear: [p('appear to be', '似乎是'), p('appear in public', '公开露面')],
  apply: [p('apply for', '申请'), p('apply to', '适用于；涂抹')],
  appoint: [p('appoint sb. as', '任命某人为'), p('make an appointment', '预约')],
  appreciate: [p('appreciate doing', '感激做'), p('appreciate art', '欣赏艺术')],
  approach: [p('approach to', '…的方法'), p('approach the issue', '处理问题')],
  appropriate: [p('be appropriate for', '适合'), p('at the appropriate time', '适时')],
  approve: [p('approve of', '赞成'), p('approve a budget', '批准预算')],
  argue: [p('argue with sb.', '与某人争论'), p('argue for/against', '支持/反对')],
  arise: [p('arise from', '由…引起'), p('problems arise', '问题出现')],
  arrange: [p('arrange for', '安排'), p('arrange a meeting', '安排会议')],
  arrest: [p('arrest sb. for', '因…逮捕'), p('under arrest', '被捕')],
  arrive: [p('arrive at/in', '到达'), p('arrive at a conclusion', '得出结论')],
  ashamed: [p('be ashamed of', '为…羞愧'), p('feel ashamed', '感到惭愧')],
  assess: [p('assess the risk', '评估风险'), p('assess performance', '评估表现')],
  assign: [p('assign a task', '分配任务'), p('be assigned to', '被派往')],
  assist: [p('assist sb. with', '协助某人做'), p('assist in', '帮助')],
  associate: [p('be associated with', '与…有关'), p('associate A with B', '把A与B联系')],
  assume: [p('assume that', '假定'), p('assume responsibility', '承担责任')],
  assure: [p('assure sb. of', '向某人保证'), p('rest assured', '放心')],
  attach: [p('attach importance to', '重视'), p('be attached to', '依恋；附属于')],
  attempt: [p('attempt to do', '试图做'), p('make an attempt', '做出尝试')],
  attend: [p('attend a meeting', '参加会议'), p('attend to', '照料；处理')],
  attendance: [p('in attendance', '出席'), p('regular attendance', '全勤')],
  attitude: [p('attitude toward', '对…的态度'), p('positive attitude', '积极态度')],
  attract: [p('attract attention', '吸引注意'), p('be attracted to', '被…吸引')],
  attribute: [p('attribute A to B', '把A归因于B'), p('key attribute', '关键属性')],
  available: [p('be available to', '可供…使用'), p('available time', '空闲时间')],
  avoid: [p('avoid doing', '避免做'), p('avoid mistakes', '避免犯错')],
  aware: [p('be aware of', '意识到'), p('raise awareness', '提高意识')],
  // === B ===
  balance: [p('keep a balance', '保持平衡'), p('balance A and B', '平衡A与B')],
  ban: [p('ban sb. from doing', '禁止某人做'), p('impose a ban', '实施禁令')],
  barrier: [p('language barrier', '语言障碍'), p('break down barriers', '打破壁垒')],
  base: [p('be based on', '基于'), p('base A on B', '以B为A的基础')],
  bear: [p('bear in mind', '牢记'), p('can\'t bear doing', '忍受不了')],
  benefit: [p('benefit from', '受益于'), p('be of benefit to', '对…有益')],
  blame: [p('blame sb. for', '因…责怪'), p('be to blame', '应受责备')],
  boast: [p('boast about', '吹嘘'), p('boast of', '拥有引以为傲的')],
  boost: [p('boost confidence', '增强信心'), p('boost the economy', '促进经济')],
  bound: [p('be bound to', '必定会'), p('be bound for', '开往')],
  break: [p('break down', '出故障；崩溃'), p('break out', '爆发')],
  brief: [p('in brief', '简言之'), p('brief summary', '简短总结')],
  burst: [p('burst into tears', '突然大哭'), p('burst out laughing', '突然大笑')],
  // === C ===
  calculate: [p('calculate the cost', '计算成本'), p('be calculated to', '旨在')],
  cancel: [p('cancel a flight', '取消航班'), p('cancel an order', '取消订单')],
  capable: [p('be capable of', '有能力做'), p('capable worker', '能干的员工')],
  care: [p('care about', '关心'), p('take care of', '照顾')],
  carry: [p('carry out', '执行'), p('carry on', '继续')],
  case: [p('in case of', '万一'), p('in no case', '绝不')],
  cause: [p('cause damage', '造成损害'), p('cause sb. to do', '导致某人做')],
  cease: [p('cease to do', '停止做'), p('without cease', '不停地')],
  certain: [p('be certain of', '确信'), p('make certain', '确保')],
  challenge: [p('face a challenge', '面对挑战'), p('meet the challenge', '迎接挑战')],
  chance: [p('by chance', '偶然'), p('take a chance', '冒一次险')],
  charge: [p('be in charge of', '负责'), p('charge sb. with', '指控某人')],
  check: [p('check in/out', '登记/退房'), p('check on', '检查核实')],
  circumstance: [p('under no circumstances', '绝不'), p('in the circumstances', '在这种情况下')],
  claim: [p('claim to do', '声称做'), p('lay claim to', '要求拥有')],
  clarify: [p('clarify the issue', '澄清问题'), p('clarify one\'s stand', '阐明立场')],
  classify: [p('classify into', '分类为'), p('be classified as', '被归类为')],
  collapse: [p('collapse suddenly', '突然倒塌'), p('economic collapse', '经济崩溃')],
  combine: [p('combine A with B', '把A与B结合'), p('combined efforts', '共同努力')],
  command: [p('have a good command of', '精通'), p('in command of', '指挥')],
  comment: [p('comment on', '对…评论'), p('make a comment', '发表评论')],
  commit: [p('commit oneself to', '致力于'), p('commit a crime', '犯罪')],
  common: [p('in common with', '与…相同'), p('common sense', '常识')],
  communicate: [p('communicate with', '与…交流'), p('communicate ideas', '传达想法')],
  compare: [p('compare A with B', '比较A与B'), p('compare A to B', '把A比作B')],
  compensate: [p('compensate for', '弥补；赔偿'), p('compensate sb. for', '赔偿某人')],
  compete: [p('compete with/against', '与…竞争'), p('compete for', '争夺')],
  complain: [p('complain about', '抱怨'), p('complain to sb.', '向某人投诉')],
  complement: [p('complement each other', '互补'), p('perfect complement', '完美补充')],
  complex: [p('complex problem', '复杂问题'), p('complex system', '复杂系统')],
  compliment: [p('pay a compliment to', '赞美某人'), p('compliment sb. on', '称赞某人')],
  comply: [p('comply with', '遵守；服从'), p('comply with regulations', '遵守规定')],
  compose: [p('be composed of', '由…组成'), p('compose music', '作曲')],
  compromise: [p('reach a compromise', '达成妥协'), p('compromise on', '在…妥协')],
  conceal: [p('conceal the truth', '隐瞒真相'), p('conceal from sb.', '对某人隐瞒')],
  concentrate: [p('concentrate on', '专注于'), p('concentrate efforts', '集中精力')],
  concern: [p('be concerned about', '担心'), p('as far as I\'m concerned', '就我而言')],
  conclude: [p('conclude from', '从…得出结论'), p('conclude with', '以…结束')],
  condemn: [p('condemn violence', '谴责暴力'), p('be condemned to', '被判处')],
  conduct: [p('conduct research', '开展研究'), p('conduct a survey', '进行调查')],
  conference: [p('hold a conference', '举行会议'), p('conference on sth.', '关于…的会议')],
  confess: [p('confess to doing', '承认做了'), p('confess a fault', '坦白过错')],
  confident: [p('be confident in', '对…有信心'), p('feel confident', '感到自信')],
  confirm: [p('confirm a rumor', '证实谣言'), p('confirm an order', '确认订单')],
  conflict: [p('come into conflict', '发生冲突'), p('conflict with', '与…冲突')],
  conform: [p('conform to', '符合；遵守'), p('conform to standards', '符合标准')],
  confuse: [p('confuse A with B', '混淆A和B'), p('be confused about', '对…困惑')],
  congratulate: [p('congratulate sb. on', '祝贺某人'), p('warm congratulations', '热烈祝贺')],
  connect: [p('connect A to B', '连接A到B'), p('be connected with', '与…相关')],
  conscious: [p('be conscious of', '意识到'), p('health-conscious', '注重健康的')],
  consent: [p('consent to', '同意'), p('mutual consent', '双方同意')],
  consequence: [p('as a consequence', '因此'), p('take the consequences', '承担后果')],
  consider: [p('consider doing', '考虑做'), p('be considered as', '被认为是')],
  consist: [p('consist of', '由…组成'), p('consist in', '在于')],
  consistent: [p('be consistent with', '与…一致'), p('consistent effort', '持续努力')],
  constant: [p('constant change', '不断变化'), p('at a constant speed', '匀速地')],
  constitute: [p('constitute a threat', '构成威胁'), p('constitute the majority', '占大多数')],
  consume: [p('consume energy', '消耗能源'), p('time-consuming', '耗时的')],
  consumption: [p('energy consumption', '能源消耗'), p('domestic consumption', '国内消费')],
  contact: [p('keep in contact with', '保持联系'), p('lose contact', '失联')],
  contain: [p('contain information', '包含信息'), p('contain oneself', '克制自己')],
  content: [p('be content with', '满足于'), p('main content', '主要内容')],
  contrary: [p('contrary to', '与…相反'), p('on the contrary', '恰恰相反')],
  contrast: [p('in contrast to', '与…形成对比'), p('by contrast', '相比之下')],
  contribute: [p('contribute to', '有助于；导致'), p('contribute money', '捐款')],
  control: [p('under control', '在控制下'), p('lose control of', '失去控制')],
  convenient: [p('be convenient for', '对…方便'), p('at one\'s convenience', '在方便时')],
  convert: [p('convert A into B', '把A转化为B'), p('convert data', '转换数据')],
  convey: [p('convey a message', '传达信息'), p('convey feelings', '表达情感')],
  convince: [p('convince sb. of', '使某人信服'), p('be convinced that', '确信')],
  cooperate: [p('cooperate with', '与…合作'), p('close cooperation', '密切合作')],
  cope: [p('cope with', '应付；处理'), p('cope with stress', '应对压力')],
  count: [p('count on', '指望；依赖'), p('count down', '倒计时')],
  cover: [p('cover the cost', '支付费用'), p('cover an area', '覆盖面积')],
  create: [p('create opportunities', '创造机会'), p('create a balance', '营造平衡')],
  critical: [p('be critical of', '对…挑剔/批评'), p('critical moment', '关键时刻')],
  crucial: [p('be crucial to', '对…至关重要'), p('crucial factor', '关键因素')],
  curious: [p('be curious about', '对…好奇'), p('out of curiosity', '出于好奇')],
  // === D ===
  damage: [p('do damage to', '损害'), p('cause damage', '造成破坏')],
  deal: [p('deal with', '处理'), p('a great deal of', '大量')],
  debate: [p('debate on/over', '就…辩论'), p('under debate', '在争论中')],
  decade: [p('in the past decade', '过去十年里'), p('decades ago', '几十年前')],
  decide: [p('decide on', '选定'), p('decide to do', '决定做')],
  decline: [p('decline to do', '婉拒做'), p('sharp decline', '急剧下降')],
  decrease: [p('decrease by', '减少了'), p('decrease in', '在…方面减少')],
  dedicate: [p('dedicate oneself to', '献身于'), p('be dedicated to', '致力于')],
  defend: [p('defend against', '防御'), p('defend oneself', '为自己辩护')],
  define: [p('define A as B', '把A定义为B'), p('clearly defined', '定义清晰的')],
  delay: [p('delay doing', '推迟做'), p('without delay', '毫不拖延')],
  deliver: [p('deliver a speech', '发表演讲'), p('deliver goods', '送货')],
  demand: [p('in great demand', '需求很大'), p('demand to do', '要求做')],
  demonstrate: [p('demonstrate skills', '展示技能'), p('clearly demonstrate', '清楚表明')],
  deny: [p('deny doing', '否认做过'), p('there is no denying', '不可否认')],
  depart: [p('depart from', '偏离；离开'), p('depart for', '动身前往')],
  depend: [p('depend on', '取决于；依赖'), p('it depends', '视情况而定')],
  deprive: [p('deprive sb. of', '剥夺某人'), p('deprive of rights', '剥夺权利')],
  derive: [p('derive from', '源于'), p('derive pleasure from', '从…获得乐趣')],
  desert: [p('desert a post', '擅离职守'), p('desert island', '荒岛')],
  deserve: [p('deserve praise', '值得表扬'), p('deserve to do', '理应做')],
  desire: [p('desire for', '对…的渴望'), p('have a desire to', '渴望做')],
  despite: [p('despite the fact', '尽管事实是'), p('despite difficulty', '尽管困难')],
  dessert: [p('have dessert', '吃甜点'), p('sweet dessert', '甜品')],
  determine: [p('be determined to do', '决心做'), p('determine the cause', '查明原因')],
  develop: [p('develop a habit', '养成习惯'), p('developing country', '发展中国家')],
  devote: [p('devote oneself to', '致力于'), p('devote time to', '投入时间于')],
  differ: [p('differ from', '不同于'), p('differ in', '在…方面不同')],
  different: [p('be different from', '与…不同'), p('make a difference', '起作用；改变')],
  difficulty: [p('have difficulty in', '做…有困难'), p('overcome difficulties', '克服困难')],
  disappoint: [p('be disappointed with', '对…失望'), p('to one\'s disappointment', '令人失望的是')],
  discourage: [p('discourage sb. from', '劝阻某人做'), p('feel discouraged', '感到灰心')],
  dismiss: [p('dismiss an idea', '不予考虑'), p('dismiss sb. from', '解雇某人')],
  display: [p('on display', '展出中'), p('display confidence', '表现自信')],
  dispose: [p('dispose of', '处理掉'), p('at one\'s disposal', '供某人支配')],
  distinguish: [p('distinguish A from B', '区分A和B'), p('distinguish between', '辨别')],
  distract: [p('distract sb. from', '分散某人注意'), p('easily distracted', '易分心的')],
  distribute: [p('distribute to/among', '分发给'), p('evenly distributed', '分布均匀')],
  diverse: [p('diverse culture', '多元文化'), p('be diverse from', '与…不同')],
  doubt: [p('no doubt', '毫无疑问'), p('doubt whether', '怀疑是否')],
  due: [p('due to', '由于'), p('be due to do', '预定做')],
  // === E ===
  eager: [p('be eager to do', '渴望做'), p('be eager for', '渴求')],
  earn: [p('earn a living', '谋生'), p('earn respect', '赢得尊重')],
  economy: [p('develop the economy', '发展经济'), p('global economy', '全球经济')],
  effect: [p('have an effect on', '对…有影响'), p('take effect', '生效')],
  effective: [p('effective way', '有效方法'), p('be effective in', '在…上有效')],
  efficient: [p('energy efficient', '节能的'), p('efficient use of', '高效利用')],
  effort: [p('make an effort', '努力'), p('spare no effort', '不遗余力')],
  emerge: [p('emerge from', '从…出现'), p('newly emerged', '新出现的')],
  emphasis: [p('lay emphasis on', '强调'), p('place emphasis on', '重视')],
  emphasize: [p('emphasize the importance', '强调重要性'), p('strongly emphasize', '着重强调')],
  enable: [p('enable sb. to do', '使某人能做'), p('enable access', '开通访问')],
  encounter: [p('encounter difficulties', '遇到困难'), p('chance encounter', '偶然相遇')],
  encourage: [p('encourage sb. to do', '鼓励某人做'), p('feel encouraged', '受鼓舞')],
  endure: [p('endure hardship', '忍受艰辛'), p('endure pain', '忍受痛苦')],
  engage: [p('engage in', '从事；参与'), p('be engaged to', '与…订婚')],
  enhance: [p('enhance efficiency', '提高效率'), p('enhance quality', '提升质量')],
  ensure: [p('ensure safety', '确保安全'), p('ensure that', '保证…')],
  equip: [p('be equipped with', '配备有'), p('equip sb. for', '使某人做好准备')],
  equivalent: [p('be equivalent to', '相当于'), p('rough equivalent', '大致相等物')],
  escape: [p('escape from', '逃离'), p('narrow escape', '九死一生')],
  essential: [p('be essential to/for', '对…不可或缺'), p('essential skill', '基本技能')],
  establish: [p('establish a system', '建立制度'), p('establish contact', '建立联系')],
  evaluate: [p('evaluate performance', '评估表现'), p('evaluate the result', '评价结果')],
  evade: [p('evade tax', '逃税'), p('evade responsibility', '逃避责任')],
  evidence: [p('clear evidence', '确凿证据'), p('give evidence', '作证')],
  evoke: [p('evoke memories', '唤起回忆'), p('evoke sympathy', '引起同情')],
  exceed: [p('exceed expectations', '超出预期'), p('exceed the limit', '超限')],
  except: [p('except for', '除了…外'), p('except that', '除了…')],
  exchange: [p('in exchange for', '作为交换'), p('exchange ideas', '交流思想')],
  exclude: [p('exclude A from B', '把A排除出B'), p('mutually exclusive', '互斥')],
  execute: [p('execute a plan', '执行计划'), p('execute an order', '执行命令')],
  exhaust: [p('be exhausted from', '因…筋疲力尽'), p('exhaust resources', '耗尽资源')],
  exist: [p('come into existence', '产生'), p('exist in', '存在于')],
  expand: [p('expand the market', '扩大市场'), p('expand on', '详述')],
  expect: [p('expect sb. to do', '期待某人做'), p('live up to expectations', '不负期望')],
  expend: [p('expend energy on', '在…消耗精力'), p('expend money', '花费金钱')],
  expense: [p('at the expense of', '以…为代价'), p('living expenses', '生活费')],
  expose: [p('be exposed to', '暴露于；接触'), p('expose the truth', '揭露真相')],
  extend: [p('extend a deadline', '延长截止期'), p('extend thanks to', '向…致谢')],
  extent: [p('to some extent', '某种程度上'), p('to a large extent', '很大程度上')],
  // === F–G ===
  facilitate: [p('facilitate learning', '促进学习'), p('facilitate communication', '方便沟通')],
  fail: [p('fail to do', '未能做'), p('fail in', '在…失败')],
  familiar: [p('be familiar with', '熟悉某物'), p('be familiar to', '为某人所熟悉')],
  fault: [p('find fault with', '挑剔'), p('at fault', '有过错')],
  favor: [p('in favor of', '支持'), p('do sb. a favor', '帮某人忙')],
  feature: [p('key feature', '主要特征'), p('feature in', '在…占重要地位')],
  figure: [p('figure out', '弄明白；算出'), p('key figure', '关键人物')],
  focus: [p('focus on', '专注于'), p('out of focus', '模糊不清')],
  fond: [p('be fond of', '喜欢'), p('fond memory', '美好回忆')],
  forbid: [p('forbid sb. to do', '禁止某人做'), p('forbid doing', '禁止做')],
  force: [p('force sb. to do', '强迫某人做'), p('come into force', '生效')],
  free: [p('be free from', '免于'), p('set free', '释放')],
  fright: [p('in fright', '惊恐地'), p('take fright at', '对…受惊')],
  function: [p('function as', '充当'), p('brain function', '大脑功能')],
  fundamental: [p('fundamental change', '根本改变'), p('fundamental right', '基本权利')],
  gain: [p('gain experience', '获得经验'), p('gain access to', '获得使用权')],
  generous: [p('be generous with', '在…慷慨'), p('generous donation', '慷慨捐赠')],
  grateful: [p('be grateful to sb.', '感激某人'), p('be grateful for', '因…感谢')],
  guarantee: [p('guarantee quality', '保证质量'), p('under guarantee', '在保修期内')],
  guilty: [p('be guilty of', '犯有…罪'), p('feel guilty about', '对…愧疚')],
  // === H–L ===
  handle: [p('handle stress', '应对压力'), p('handle with care', '小心轻放')],
  harm: [p('do harm to', '对…有害'), p('be harmful to', '有害于')],
  hesitate: [p('hesitate to do', '犹豫做'), p('without hesitation', '毫不犹豫')],
  highlight: [p('highlight the need', '强调需求'), p('career highlight', '职业亮点')],
  identify: [p('identify with', '认同'), p('identify the problem', '识别问题')],
  ignore: [p('ignore the warning', '忽视警告'), p('cannot be ignored', '不容忽视')],
  illustrate: [p('illustrate a point', '阐明观点'), p('vividly illustrate', '生动说明')],
  imagine: [p('imagine doing', '想象做'), p('beyond imagination', '难以想象')],
  impact: [p('have an impact on', '对…有影响'), p('major impact', '重大影响')],
  implement: [p('implement a policy', '实施政策'), p('implement a plan', '执行计划')],
  imply: [p('imply that', '暗示…'), p('strongly imply', '强烈暗示')],
  impose: [p('impose on', '强加于'), p('impose a fine', '罚款')],
  impress: [p('be impressed by', '对…印象深刻'), p('make an impression', '留下印象')],
  improve: [p('improve skills', '提升技能'), p('room for improvement', '提升空间')],
  incline: [p('be inclined to', '倾向于'), p('natural inclination', '天生倾向')],
  include: [p('be included in', '包含在内'), p('including', '包括')],
  increase: [p('increase by', '增加了'), p('increase in', '在…方面增长')],
  indicate: [p('indicate that', '表明…'), p('clearly indicate', '清楚指示')],
  indifferent: [p('be indifferent to', '对…冷漠'), p('indifferent attitude', '冷淡态度')],
  individual: [p('individual needs', '个人需求'), p('as an individual', '作为个体')],
  inevitable: [p('inevitable result', '必然结果'), p('seem inevitable', '似乎不可避免')],
  infer: [p('infer from', '从…推断'), p('logically infer', '合理推断')],
  inference: [p('make an inference', '做出推断'), p('draw an inference from', '从…推出')],
  influence: [p('have influence on', '对…有影响'), p('under the influence of', '受…影响')],
  inform: [p('inform sb. of', '通知某人'), p('keep sb. informed', '随时告知')],
  injection: [p('an injection of', '…的注入/投入'), p('give sb. an injection', '给某人打针')],
  insist: [p('insist on', '坚持'), p('insist that', '坚决主张')],
  inspect: [p('inspect quality', '检查质量'), p('closely inspect', '仔细视察')],
  inspire: [p('inspire sb. to do', '激励某人做'), p('be inspired by', '受…启发')],
  instead: [p('instead of', '而不是'), p('do it instead', '改做此事')],
  intend: [p('intend to do', '打算做'), p('be intended for', '专为…设计')],
  interact: [p('interact with', '与…互动'), p('social interaction', '社交互动')],
  interfere: [p('interfere with', '干扰；妨碍'), p('interfere in', '干涉')],
  interpret: [p('interpret A as B', '把A解读为B'), p('interpret data', '解读数据')],
  invade: [p('invade a country', '入侵国家'), p('invade privacy', '侵犯隐私')],
  invaluable: [p('be invaluable to', '对…极其宝贵'), p('invaluable experience', '宝贵经验')],
  involve: [p('be involved in', '参与；卷入'), p('involve doing', '包含；需要做')],
  jealous: [p('be jealous of', '嫉妒'), p('jealous feeling', '嫉妒心')],
  justify: [p('justify one\'s action', '为行为辩护'), p('hard to justify', '难以证明正当')],
  keep: [p('keep up with', '跟上'), p('keep in mind', '记住')],
  lack: [p('lack of', '缺乏'), p('be lacking in', '欠缺')],
  launch: [p('launch a campaign', '发起活动'), p('launch a product', '推出产品')],
  lead: [p('lead to', '导致'), p('take the lead', '带头')],
  liable: [p('be liable for', '对…负责'), p('be liable to', '易于；可能')],
  likely: [p('be likely to do', '可能做'), p('most likely', '极有可能')],
  limit: [p('limit A to B', '将A限制在B'), p('without limit', '无限制')],
  link: [p('link A with B', '把A与B相连'), p('direct link', '直接联系')],
  look: [p('look forward to', '期待'), p('look into', '调查')],
  // === M–P ===
  maintain: [p('maintain a balance', '保持平衡'), p('maintain contact', '保持联系')],
  major: [p('major in', '主修'), p('play a major role', '起重要作用')],
  manage: [p('manage to do', '设法做成'), p('manage time', '管理时间')],
  matter: [p('no matter what', '无论什么'), p('as a matter of fact', '事实上')],
  mean: [p('mean to do', '打算做'), p('mean doing', '意味着做')],
  measure: [p('take measures', '采取措施'), p('in some measure', '某种程度上')],
  mention: [p('not to mention', '更不用说'), p('worth mentioning', '值得一提')],
  mind: [p('mind doing', '介意做'), p('change one\'s mind', '改变主意')],
  modify: [p('modify a plan', '修改计划'), p('slightly modified', '略作修改')],
  motivate: [p('motivate sb. to do', '激励某人做'), p('highly motivated', '积极性高的')],
  neglect: [p('neglect one\'s duty', '玩忽职守'), p('neglect to do', '忽略做')],
  object: [p('object to', '反对'), p('object of study', '研究对象')],
  oblige: [p('be obliged to do', '被迫/有义务做'), p('feel obliged', '觉得应该')],
  observe: [p('observe rules', '遵守规则'), p('closely observe', '密切观察')],
  obtain: [p('obtain permission', '获得许可'), p('obtain results', '取得成果')],
  obvious: [p('be obvious to', '对…很明显'), p('obvious reason', '明显原因')],
  occupy: [p('be occupied with', '忙于'), p('occupy space', '占用空间')],
  occur: [p('occur to sb.', '某人突然想到'), p('errors occur', '发生错误')],
  offer: [p('offer to do', '主动提出做'), p('offer help', '提供帮助')],
  operate: [p('operate on', '给…动手术'), p('operate a machine', '操作机器')],
  oppose: [p('be opposed to', '反对'), p('oppose a bill', '反对法案')],
  overcome: [p('overcome obstacles', '克服障碍'), p('overcome fear', '克服恐惧')],
  owe: [p('owe A to B', '把A归功于B'), p('owe sb. money', '欠某人钱')],
  participate: [p('participate in', '参加'), p('active participation', '积极参与')],
  particular: [p('in particular', '尤其'), p('be particular about', '对…挑剔')],
  passion: [p('passion for', '对…的热情'), p('passionate about', '热衷于')],
  pay: [p('pay attention to', '注意'), p('pay off', '还清；取得成功')],
  perceive: [p('perceive A as B', '将A视为B'), p('widely perceived', '普遍认为')],
  perform: [p('perform well', '表现出色'), p('perform a task', '执行任务')],
  permit: [p('permit doing', '允许做'), p('weather permitting', '天气允许的话')],
  persist: [p('persist in', '坚持'), p('symptoms persist', '症状持续')],
  persuade: [p('persuade sb. to do', '说服某人做'), p('persuade sb. into', '劝服某人')],
  pervade: [p('pervade the room', '弥漫房间'), p('fear pervades', '恐惧蔓延')],
  positive: [p('be positive about', '对…乐观'), p('positive attitude', '积极态度')],
  possess: [p('possess skills', '具备技能'), p('in possession of', '拥有')],
  potential: [p('potential risk', '潜在风险'), p('realize potential', '发挥潜能')],
  practice: [p('put into practice', '付诸实践'), p('practice doing', '练习做')],
  praise: [p('praise sb. for', '因…表扬某人'), p('win high praise', '赢得高度评价')],
  precious: [p('precious time', '宝贵时间'), p('precious to sb.', '对某人珍贵')],
  predict: [p('predict the future', '预测未来'), p('hard to predict', '难以预测')],
  prefer: [p('prefer A to B', '宁愿A不要B'), p('prefer to do', '更喜欢做')],
  prepare: [p('prepare for', '为…做准备'), p('be well prepared', '准备充分')],
  present: [p('at present', '目前'), p('present A with B', '向A赠送B')],
  preserve: [p('preserve culture', '保护文化'), p('well preserved', '保存完好')],
  pretend: [p('pretend to be', '假装是'), p('pretend not to see', '假装没看见')],
  prevent: [p('prevent sb. from', '阻止某人做'), p('prevent disease', '预防疾病')],
  previous: [p('previous experience', '以往经验'), p('previous day', '前一天')],
  principal: [p('principal reason', '主要原因'), p('school principal', '校长')],
  principle: [p('in principle', '原则上'), p('stick to principles', '坚持原则')],
  prior: [p('prior to', '在…之前'), p('prior notice', '事先通知')],
  process: [p('in the process of', '在…过程中'), p('process data', '处理数据')],
  produce: [p('produce results', '产生结果'), p('mass produce', '批量生产')],
  profit: [p('profit from', '从…获利'), p('make a profit', '盈利')],
  prohibit: [p('prohibit sb. from doing sth.', '禁止某人做某事'), p('strictly prohibited', '严禁')],
  promote: [p('promote growth', '促进增长'), p('be promoted to', '升职为')],
  propose: [p('propose a plan', '提出计划'), p('propose doing', '建议做')],
  prospect: [p('job prospects', '就业前景'), p('prospect of', '…的前景')],
  protect: [p('protect A from B', '保护A免受B'), p('protect environment', '保护环境')],
  proud: [p('be proud of', '为…自豪'), p('proud moment', '自豪时刻')],
  prove: [p('prove to be', '证明是'), p('prove oneself', '证明自己')],
  provide: [p('provide A with B', '向A提供B'), p('provide for', '供养；规定')],
  pursue: [p('pursue a dream', '追求梦想'), p('pursue a degree', '攻读学位')],
  put: [p('put off', '推迟'), p('put up with', '忍受')],
  // === Q–S ===
  qualify: [p('qualify for', '有资格'), p('qualified teacher', '合格教师')],
  quit: [p('quit doing', '停止做'), p('quit a job', '辞职')],
  quite: [p('quite a few', '相当多'), p('not quite', '不完全')],
  quiet: [p('keep quiet', '保持安静'), p('quiet night', '宁静夜晚')],
  raise: [p('raise money', '筹钱'), p('raise a question', '提出问题')],
  range: [p('range from A to B', '范围从A到B'), p('a wide range of', '广泛的')],
  react: [p('react to', '对…做出反应'), p('quick reaction', '快速反应')],
  realize: [p('realize a dream', '实现梦想'), p('fail to realize', '未能意识到')],
  reason: [p('reason for', '…的原因'), p('within reason', '合情合理')],
  recall: [p('recall doing', '回忆起做过'), p('beyond recall', '无法追回')],
  recognize: [p('recognize sb. as', '承认某人是'), p('be recognized for', '因…受认可')],
  recommend: [p('recommend doing', '建议做'), p('highly recommend', '强烈推荐')],
  recover: [p('recover from', '从…恢复'), p('recover quickly', '迅速康复')],
  reduce: [p('reduce by', '减少了'), p('reduce waste', '减少浪费')],
  refer: [p('refer to', '指的是；参考'), p('reference book', '参考书')],
  reflect: [p('reflect on', '反思'), p('reflect reality', '反映现实')],
  refuse: [p('refuse to do', '拒绝做'), p('refuse an offer', '拒绝提议')],
  regard: [p('regard A as B', '把A看作B'), p('with regard to', '关于')],
  regret: [p('regret doing', '后悔做过'), p('regret to say', '遗憾地说')],
  reject: [p('reject a proposal', '拒绝提议'), p('reject an idea', '否决想法')],
  relate: [p('be related to', '与…有关'), p('relate A to B', '把A与B关联')],
  release: [p('release stress', '释放压力'), p('release a film', '发行电影')],
  relevant: [p('be relevant to', '与…相关'), p('relevant details', '相关细节')],
  relief: [p('to one\'s relief', '令人松口气'), p('sigh of relief', '如释重负')],
  relieve: [p('relieve pain', '缓解疼痛'), p('relieve stress', '减轻压力')],
  rely: [p('rely on', '依赖；信赖'), p('rely on oneself', '依靠自己')],
  remain: [p('remain calm', '保持冷静'), p('remain to be seen', '拭目以待')],
  remind: [p('remind sb. of', '提醒某人想起'), p('remind sb. to do', '提醒某人做')],
  remove: [p('remove from', '从…移除'), p('remove doubt', '消除疑虑')],
  replace: [p('replace A with B', '用B替换A'), p('hard to replace', '难以取代')],
  reply: [p('reply to', '回复'), p('in reply to', '作为答复')],
  report: [p('report on', '报道'), p('it is reported that', '据报道')],
  represent: [p('represent the team', '代表团队'), p('stand for', '象征')],
  require: [p('require sb. to do', '要求某人做'), p('meet requirements', '满足要求')],
  research: [p('do research on', '研究'), p('research findings', '研究成果')],
  reserve: [p('reserve a table', '预订餐桌'), p('in reserve', '备用')],
  resist: [p('resist temptation', '抵制诱惑'), p('can\'t resist doing', '忍不住做')],
  resolve: [p('resolve a conflict', '解决冲突'), p('resolve to do', '决心做')],
  resort: [p('resort to', '诉诸于'), p('last resort', '最后手段')],
  respect: [p('respect for', '对…的尊重'), p('in many respects', '在很多方面')],
  respond: [p('respond to', '回应'), p('quick response', '迅速回应')],
  responsible: [p('be responsible for', '对…负责'), p('sense of responsibility', '责任感')],
  restrict: [p('restrict A to B', '将A限于B'), p('speed restriction', '限速')],
  result: [p('result in', '导致（结果）'), p('result from', '源于（原因）')],
  resume: [p('resume doing sth.', '继续做某事'), p('resume talks', '恢复会谈')],
  reveal: [p('reveal the secret', '揭露秘密'), p('research reveals', '研究揭示')],
  review: [p('review notes', '复习笔记'), p('under review', '审核中')],
  reward: [p('reward sb. for', '因…奖励'), p('in reward for', '作为回报')],
  risk: [p('risk doing', '冒险做'), p('at the risk of', '冒着…的风险')],
  role: [p('play a role in', '在…起作用'), p('key role', '关键角色')],
  sacrifice: [p('sacrifice A for B', '为B牺牲A'), p('make sacrifices', '做出牺牲')],
  satisfied: [p('be satisfied with', '对…满意'), p('satisfaction guaranteed', '保证满意')],
  scarcely: [p('scarcely ever', '几乎从不'), p('scarcely had...when', '一…就…')],
  schedule: [p('ahead of schedule', '提前'), p('on schedule', '准时')],
  seek: [p('seek advice', '寻求建议'), p('seek to do', '力图做')],
  sensitive: [p('be sensitive to', '对…敏感'), p('sensitive topic', '敏感话题')],
  separate: [p('separate A from B', '将A与B分开'), p('go separate ways', '分道扬镳')],
  series: [p('a series of', '一系列'), p('TV series', '电视剧')],
  serve: [p('serve as', '充当'), p('serve the public', '服务公众')],
  settle: [p('settle down', '定居；平静'), p('settle a dispute', '解决纠纷')],
  short: [p('be short of', '缺乏'), p('in short', '简而言之')],
  similar: [p('be similar to', '与…相似'), p('similar style', '相似风格')],
  source: [p('source of income', '收入来源'), p('reliable source', '可靠来源')],
  spare: [p('spare no effort', '不遗余力'), p('in one\'s spare time', '业余时间')],
  specialize: [p('specialize in', '专攻'), p('specialized field', '专业领域')],
  specific: [p('specific example', '具体例子'), p('be specific about', '明确说明')],
  stare: [p('stare at', '盯着'), p('blank stare', '茫然凝视')],
  stationary: [p('remain stationary', '保持静止'), p('stationary bike', '动感单车')],
  stationery: [p('office stationery', '办公文具'), p('stationery shop', '文具店')],
  stem: [p('stem from', '源自'), p('stem the tide', '遏制潮流')],
  stick: [p('stick to', '坚持'), p('stick with', '继续跟随')],
  strength: [p('build up strength', '增强体力'), p('strengths and weaknesses', '优缺点')],
  stress: [p('under stress', '承受压力'), p('stress the need', '强调需要')],
  strict: [p('be strict with sb.', '对某人严格'), p('be strict in', '对事严格')],
  struggle: [p('struggle with', '与…斗争'), p('struggle to do', '挣扎着做')],
  subject: [p('be subject to', '易受…影响；服从'), p('change the subject', '转移话题')],
  submit: [p('submit to', '屈服于；提交给'), p('submit a report', '提交报告')],
  substitute: [p('substitute A for B', '用A代替B'), p('substitute teacher', '代课老师')],
  succeed: [p('succeed in doing', '成功做'), p('succeed to', '继承')],
  suffer: [p('suffer from', '遭受；患病'), p('suffer a loss', '蒙受损失')],
  suggest: [p('suggest doing', '建议做'), p('suggest that', '表明/建议')],
  suitable: [p('be suitable for', '适合'), p('suitable place', '合适地点')],
  supply: [p('supply A with B', '向A供应B'), p('in short supply', '供不应求')],
  support: [p('in support of', '支持'), p('emotional support', '情感支持')],
  suppose: [p('be supposed to', '应该'), p('suppose that', '假设')],
  surrender: [p('surrender to', '向…投降'), p('surrender one\'s rights', '放弃权利')],
  surround: [p('be surrounded by', '被…包围'), p('surrounding area', '周边地区')],
  survive: [p('survive on', '靠…生存'), p('survive a crisis', '渡过危机')],
  suspect: [p('suspect sb. of', '怀疑某人'), p('prime suspect', '主要嫌疑人')],
  suspend: [p('suspend from', '暂停；停学'), p('suspend judgment', '暂缓判断')],
  // === T–Z ===
  take: [p('take advantage of', '利用'), p('take place', '发生')],
  tend: [p('tend to do', '倾向于做'), p('tend to sb.', '照料某人')],
  term: [p('in terms of', '就…而言'), p('come to terms with', '接受现实')],
  threaten: [p('threaten to do', '威胁要做'), p('be threatened by', '受…威胁')],
  thrive: [p('thrive on', '因…而兴旺'), p('thriving business', '繁荣的生意')],
  tired: [p('be tired of', '厌倦'), p('be tired from', '因…疲惫')],
  tolerate: [p('tolerate doing', '容忍做'), p('zero tolerance', '零容忍')],
  traditional: [p('traditional culture', '传统文化'), p('traditional values', '传统价值观')],
  transfer: [p('transfer A to B', '将A转到B'), p('transfer money', '转账')],
  transform: [p('transform A into B', '把A转变为B'), p('total transformation', '彻底变革')],
  translate: [p('translate A into B', '把A译成B'), p('literal translation', '直译')],
  treat: [p('treat A as B', '把A当作B'), p('treat sb. to', '请某人吃')],
  trend: [p('current trend', '当前趋势'), p('set a trend', '引领潮流')],
  turn: [p('turn out', '结果是'), p('turn down', '拒绝；调低')],
  typical: [p('be typical of', '是…的典型'), p('typical example', '典型例子')],
  unable: [p('be unable to do', '无法做'), p('unable to attend', '无法出席')],
  undergo: [p('undergo surgery', '接受手术'), p('undergo change', '经历变化')],
  unique: [p('be unique to', '为…独有'), p('unique opportunity', '难得机会')],
  unite: [p('unite against', '团结对抗'), p('united effort', '共同努力')],
  urge: [p('urge sb. to do', '敦促某人做'), p('strong urge', '强烈冲动')],
  urgent: [p('urgent need', '迫切需求'), p('in urgent care', '急诊')],
  use: [p('make use of', '利用'), p('be used to doing', '习惯于做')],
  valid: [p('valid reason', '合理理由'), p('be valid for', '有效期为')],
  value: [p('attach value to', '重视'), p('of great value', '很有价值')],
  vary: [p('vary from A to B', '从A到B不等'), p('vary with', '随…变化')],
  view: [p('in view of', '鉴于'), p('point of view', '观点')],
  vital: [p('be vital to/for', '对…至关重要'), p('vital role', '关键作用')],
  voluntary: [p('voluntary work', '志愿工作'), p('on a voluntary basis', '自愿地')],
  vulnerable: [p('be vulnerable to', '易受…伤害'), p('vulnerable group', '弱势群体')],
  wander: [p('wander around', '四处闲逛'), p('mind wanders', '走神')],
  warn: [p('warn sb. of/against', '警告某人'), p('warn sb. not to do', '告诫别做')],
  waste: [p('waste time doing', '浪费时间做'), p('go to waste', '被浪费')],
  witness: [p('witness an event', '目击事件'), p('bear witness to', '证明')],
  wonder: [p('no wonder', '难怪'), p('wonder whether', '想知道是否')],
  worth: [p('be worth doing', '值得做'), p('be worthy of', '配得上')],
  yield: [p('yield to', '屈服于'), p('yield results', '产出成果')],
};

function candidateStems(word) {
  const out = [word];
  if (word.length <= 3) return out;
  if (word.endsWith('ies') && word.length > 4) out.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('ied') && word.length > 4) out.push(`${word.slice(0, -3)}y`);
  if (word.endsWith('es') && word.length > 4) out.push(word.slice(0, -2));
  if (word.endsWith('s') && !word.endsWith('ss')) out.push(word.slice(0, -1));
  if (word.endsWith('ed') && word.length > 4) {
    const base = word.slice(0, -2);
    out.push(base, `${base}e`);
    if (base.length >= 3 && base.at(-1) === base.at(-2)) out.push(base.slice(0, -1));
  }
  if (word.endsWith('d') && word.length > 4) out.push(word.slice(0, -1));
  if (word.endsWith('ing') && word.length > 5) {
    const base = word.slice(0, -3);
    out.push(base, `${base}e`);
    if (base.length >= 3 && base.at(-1) === base.at(-2)) out.push(base.slice(0, -1));
  }
  if (word.endsWith('ly') && word.length > 5) out.push(word.slice(0, -2));
  return [...new Set(out)];
}

/** 查内置核心固定搭配（自动兼容常见屈折词形与重音拉丁字母如 résumé -> resume） */
export function getBuiltinCollocations(wordText) {
  const rawKey = normalizeCollocKey(wordText);
  if (!rawKey || rawKey.includes(' ')) return [];
  const key = rawKey.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const stem of candidateStems(key)) {
    const hit = BUILTIN_COLLOCATIONS[stem];
    if (hit && hit.length) return hit.map((x) => ({ phrase: x.phrase, zh: x.zh }));
  }
  return [];
}
