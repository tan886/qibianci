import { openSheet } from './dom.js';

const ECDICT_URL = 'https://github.com/skywind3000/ECDICT';

export function openDictHelp() {
  const body = document.createElement('div');
  body.className = 'dict-help';
  body.innerHTML = `
    <h3>支持的文件格式</h3>
    <table class="dict-table">
      <thead><tr><th>格式</th><th>扩展名</th><th>说明</th></tr></thead>
      <tbody>
        <tr><td>CSV</td><td>.csv</td><td>推荐，适合大规模词典，UTF-8</td></tr>
        <tr><td>TSV</td><td>.tsv</td><td>制表符分隔的词典</td></tr>
        <tr><td>JSON</td><td>.json</td><td>数组对象形式的词典</td></tr>
        <tr><td>TXT</td><td>.txt</td><td>一行一个单词和释义</td></tr>
      </tbody>
    </table>
    <p class="dict-help-hint">推荐格式：<b>CSV，UTF-8 编码</b>。当前不支持 SQLite、MDX/MDD、StarDict、ZIP、XLSX；不要把这些文件改后缀后导入。</p>

    <h3>CSV 示例</h3>
    <pre class="dict-code">word,phonetic,translation,pos
apple,/ˈæpəl/,苹果,n.
abandon,/əˈbændən/,放弃；抛弃,v.
approach,/əˈprəʊtʃ/,接近；方法,n./v.</pre>
    <ul class="dict-list">
      <li><b>word</b>：英文单词，必填。</li>
      <li><b>phonetic</b>：音标，可空。</li>
      <li><b>translation</b>：中文释义，可空。</li>
      <li><b>pos</b>：词性，可空。</li>
      <li>支持引号、引号内逗号和 UTF-8 BOM；释义里的字面 \\n 会转成「；」。</li>
    </ul>

    <h3>JSON 示例</h3>
    <pre class="dict-code">[
  {
    "word": "apple",
    "phonetic": "/ˈæpəl/",
    "translation": "苹果",
    "pos": "n."
  },
  {
    "word": "abandon",
    "phonetic": "/əˈbændən/",
    "meaning": "放弃；抛弃",
    "pos": "v."
  }
]</pre>
    <p class="dict-help-hint">同时兼容 <code>{"words": []}</code> 和 <code>{"dict": []}</code>；字段名兼容 word/单词、phonetic/音标、translation/meaning/definition/释义、pos/词性。</p>

    <h3>TXT 示例</h3>
    <pre class="dict-code">apple	/ˈæpəl/	苹果
abandon	/əˈbændən/	放弃；抛弃
approach 接近；方法</pre>
    <ul class="dict-list">
      <li>一行一个单词。</li>
      <li>可以用制表符分隔「单词 / 音标 / 释义」。</li>
      <li>简单文本可以直接「单词 释义」。</li>
      <li>复杂词条、多字段文件推荐改用 CSV。</li>
    </ul>

    <h3>推荐词典来源</h3>
    <p class="dict-help-hint">
      推荐 ECDICT 英汉词典数据库：
      <a href="${ECDICT_URL}" target="_blank" rel="noopener">${ECDICT_URL}</a><br />
      在项目页面下载 <b>ecdict.csv</b> 或 <b>ecdict.mini.csv</b>，不要下载该项目的 MDX、SQLite、StarDict 等其他格式再导入。
    </p>
    <ul class="dict-list">
      <li>ECDICT 常见字段：word、phonetic、definition、translation、pos、collins、oxford、tag、bnc、frq、exchange、detail、audio。</li>
      <li>当前 APP 只映射：word → 单词，phonetic → 音标，translation（优先）或 definition → 释义，pos → 词性。</li>
      <li>其他扩展字段暂不导入，不会假装已识别。</li>
      <li>如果同时存在 definition 和 translation，默认优先 translation 作为中文释义；也可以手动选择列。</li>
      <li>ECDICT 项目标注 MIT License；APP 不打包第三方词典数据，只提供导入能力和下载来源指引。</li>
    </ul>

    <div class="key-warn">
      导入时可勾选「只保留我现有词库里出现的单词」，大词典只存需要的部分；导入词典不会覆盖词库里已有的音标和释义。
    </div>
  `;
  const sheet = openSheet({
    title: '词典文件格式说明',
    subtitle: 'CSV / TSV / JSON / TXT · 推荐 ECDICT CSV',
    body,
    footer: '<button class="btn-primary wide" type="button" data-close>知道了</button>',
  });
  sheet.footer.querySelector('[data-close]').addEventListener('click', () => sheet.close());
  return sheet;
}
