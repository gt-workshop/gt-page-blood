// What other programs put on the clipboard, shortened, in the form that `paste` takes.

export const word = {
  html: `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><meta name=Generator content="Microsoft Word 15"><style><!-- p.MsoNormal, li.MsoNormal {margin:0in; font-size:12.0pt; font-family:"Calibri",sans-serif;} h1 {font-size:16.0pt;} --></style></head><body lang=EN-US style='tab-interval:.5in;word-wrap:break-word'><!--StartFragment-->
<p class=MsoTitle>Report<o:p></o:p></p>
<h1>Introduction<o:p></o:p></h1>
<p class=MsoNormal>Some <b>bold</b> and <i>italic</i> and <u>underlined</u> text with a <a href="https://example.com/doc">link</a>.<o:p></o:p></p>
<p class=MsoNormal><o:p>&nbsp;</o:p></p>
<p class=MsoListParagraphCxSpFirst style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol;mso-fareast-font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>First<o:p></o:p></p>
<p class=MsoListParagraphCxSpLast style='text-indent:-.25in;mso-list:l0 level1 lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>Second<o:p></o:p></p>
<!--EndFragment--></body></html>`,
  text: 'Report\nIntroduction\nSome bold and italic and underlined text with a link.\n\n·      First\n·      Second\n',
};

export const excel = {
  html: `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta http-equiv=Content-Type content="text/html; charset=utf-8"><style><!--table {mso-displayed-decimal-separator:"\\.";} td {padding-top:1px; color:black; font-size:12.0pt;} .xl65 {font-weight:700;} --></style></head><body link="#0563C1"><table border=0 cellpadding=0 cellspacing=0 width=174 style='border-collapse:collapse;width:130pt'><!--StartFragment--><col width=87 span=2 style='width:65pt'><tr height=21 style='height:16.0pt'><td height=21 class=xl65 width=87>River</td><td class=xl65 width=87>Length</td></tr><tr height=21><td height=21>Glomma</td><td align=right>621</td></tr><tr><td></td><td align=right>5%</td></tr><!--EndFragment--></table></body></html>`,
  text: 'River\tLength\nGlomma\t621\n\t5%\n',
};

export const sheets = {
  html: `<meta charset='utf-8'><google-sheets-html-origin><style type="text/css"><!--td {border: 1px solid #cccccc;}br {mso-data-placement:same-cell;}--></style><table xmlns="http://www.w3.org/1999/xhtml" cellspacing="0" cellpadding="0" dir="ltr" border="1" style="table-layout:fixed;font-size:10pt;font-family:Arial;width:0px;border-collapse:collapse;border:none" data-sheets-root="1"><colgroup><col width="100"/><col width="100"/></colgroup><tbody><tr style="height:21px;"><td style="overflow:hidden;padding:2px 3px 2px 3px;vertical-align:bottom;font-weight:bold;" data-sheets-value="{&quot;1&quot;:2,&quot;2&quot;:&quot;River&quot;}">River</td><td style="overflow:hidden;padding:2px 3px 2px 3px;" data-sheets-value="{&quot;1&quot;:3,&quot;3&quot;:621}">621</td></tr></tbody></table>`,
  text: 'River\t621',
};
export const cell = {
  html: `<meta charset='utf-8'><style type="text/css"><!--td {border: 1px solid #cccccc;}br {mso-data-placement:same-cell;}--></style><span style="font-size:10pt;font-family:Arial;font-style:normal;" data-sheets-root="1" data-sheets-value="{&quot;1&quot;:2,&quot;2&quot;:&quot;Glomma&quot;}">Glomma</span>`,
  text: 'Glomma',
};

/** A few words of a document in Google Docs, which says in its own way that they aren't bold. */
export const docsWords = {
  html: `<meta charset='utf-8'><meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-77aa"><span style="font-size:11pt;font-family:Arial,sans-serif;font-weight:400;white-space:pre-wrap;">only a few </span><span style="font-size:11pt;font-weight:700;white-space:pre-wrap;">words</span></b>`,
  text: 'only a few words',
};

export const notion = {
  html: `<meta charset='utf-8'><h2>Rivers</h2>\n<p>A <strong>long</strong> one.</p>\n<ul>\n<li>Salmon\n<ul>\n<li>Atlantic</li>\n</ul>\n</li>\n<li>[ ] Trout</li>\n</ul>\n<hr>\n<pre><code class="language-js">let a = 1;\n</code></pre>\n<!-- notionvc: 2b1f5a2e-aaaa -->`,
  text: '## Rivers\n\nA **long** one.\n\n- Salmon\n    - Atlantic\n- [ ]  Trout\n\n---\n\n```js\nlet a = 1;\n```',
};

export const notes = {
  html: `<!DOCTYPE html PUBLIC "-//W3C//DTD HTML 4.01//EN" "http://www.w3.org/TR/html4/strict.dtd"><html><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><meta name="Generator" content="Cocoa HTML Writer"><style type="text/css">p.p1 {margin: 0.0px 0.0px 0.0px 0.0px; font: 13.0px 'Helvetica Neue'} ul.ul1 {list-style-type: disc}</style></head><body><p class="p1"><b>Groceries</b></p><p class="p2"><br></p><ul class="ul1"><li class="li1"><span class="s1"></span>Bread</li><li class="li1"><span class="s1"></span>Two <i>lemons</i></li></ul></body></html>`,
  text: 'Groceries\n\n• Bread\n• Two lemons\n',
};

export const slack = {
  html: `<meta charset='utf-8'><span style="color: rgb(29, 28, 29); font-size: 15px; white-space: normal; display: inline !important; float: none;">See<span> </span></span><b data-stringify-type="bold" style="box-sizing: inherit; font-weight: 700;">this</b><span style="font-size: 15px;"><span> </span>and<span> </span></span><code data-stringify-type="code" class="c-mrkdwn__code" style="white-space: pre-wrap;">code</code>`,
  text: 'See this and code',
};

export const gmail = {
  html: `<meta charset='utf-8'><div dir="ltr">Hello Ada,<div><br></div><div>The river is <b>high</b>.</div><div><br></div><div>Yours</div></div><br class="Apple-interchange-newline">`,
  text: 'Hello Ada,\n\nThe river is high.\n\nYours',
};

export const github = {
  html: `<meta charset='utf-8'><h3 dir="auto" style="box-sizing: border-box; margin-top: 24px;">Install</h3><p dir="auto" style="white-space: normal;">Run<span> </span><code style="white-space: break-spaces;">pnpm install</code><span> </span>first.</p><div class="highlight highlight-source-shell notranslate overflow-auto" dir="auto"><pre class="notranslate" style="white-space: pre;">pnpm install\npnpm <span class="pl-c1">dev</span></pre></div><table role="table"><thead><tr><th>A</th><th align="right">B</th></tr></thead><tbody><tr><td>1</td><td align="right">2</td></tr></tbody></table>`,
  text: 'Install\n\nRun pnpm install first.\n\npnpm install\npnpm dev\nA\tB\n1\t2',
};

/** A line of a program, which isn't Markdown. */
export const codeLine = {
  html: `<meta charset='utf-8'><div style="color: #cccccc;font-family: Menlo;white-space: pre;"><div><span style="color: #c586c0;">const</span><span> a = 1;</span></div></div>`,
  text: 'const a = 1;',
};

export const wikipedia = {
  html: `<meta charset='utf-8'><p style="margin: 0.5em 0px;">The<span> </span><b>Glomma</b><span> </span>is<span> </span><a href="https://en.wikipedia.org/wiki/Norway" title="Norway" style="text-decoration: none;">Norway</a>'s longest river.<sup id="cite_ref-1" class="reference"><a href="https://en.wikipedia.org/wiki/Glomma#cite_note-1"><span class="cite-bracket">[</span>1<span class="cite-bracket">]</span></a></sup></p><figure typeof="mw:File/Thumb"><a href="/wiki/File:A.jpg"><img alt="A river" src="https://upload.wikimedia.org/a.jpg" width="250" height="188"></a><figcaption>Near Oslo</figcaption></figure><h2 id="Course">Course</h2><dl><dt>Source</dt><dd>Aursunden</dd></dl>`,
  text: "The Glomma is Norway's longest river.[1]\n\nNear Oslo\nCourse\nSource\nAursunden",
};

export const terminal = {
  text: '$ pnpm test\n  ok 1 - reads\n  ok 2 - writes\n# tests 2',
};

/** A picture of a website, which a document doesn't take from there. */
export const pictureOfSite = {
  html: `<meta charset='utf-8'><img src="https://example.com/mountain.png" alt="Mountain"/>`,
};
/** A link of a website with its words. */
export const linkOfSite = {
  html: `<meta charset='utf-8'><a href="https://example.com/mill">The old mill</a>`,
  text: 'The old mill',
};
/** What the field for the address of a browser gives. */
export const addressOfBrowser = {
  html: `<meta charset='utf-8'><a href="https://example.com/mill">https://example.com/mill</a>`,
  text: 'https://example.com/mill',
};
