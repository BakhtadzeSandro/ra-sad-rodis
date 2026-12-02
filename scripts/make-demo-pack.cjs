// Builds fixtures/demo-pack.docx — a made-up pack that is safe to commit and to show on screen.
// Run: node scripts/make-demo-pack.cjs
const fs = require('node:fs');
const zlib = require('node:zlib');
const JSZip = require('jszip');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const p = (text) => `<w:p><w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
const IMG = (rid) =>
  `<w:p><w:r><w:drawing><wp:inline><wp:extent cx="3600000" cy="2250000"/><wp:docPr id="1" name="img"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="img"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="3600000" cy="2250000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;

// A plain PNG: horizontal bands, no external assets needed.
function png(w, h, bands) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const c = bands[Math.floor((y / h) * bands.length)];
    const row = y * (w * 3 + 1);
    for (let x = 0; x < w; x++) raw.set(c, row + 1 + x * 3);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const body = [
  p('სადემონსტრაციო ლიგა'),
  p('ტური 3 — დეკემბერი'),
  p('ავტორები: ნინო მაგალითაძე, გიორგი ნიმუშაძე'),
  p('მადლობა ტესტირებისთვის ყველას.'),

  p('1.'),
  p('ამბობენ, რომ გი დე მოპასანი, რომელიც ამ ნაგებობის აშენებას ეწინააღმდეგებოდა, ხშირად სადილობდა იქაურ რესტორანში — მისი თქმით, ეს იყო პარიზში ერთადერთი ადგილი, საიდანაც ის არ ჩანდა. დაასახელეთ ნაგებობა.'),
  p('პასუხი: ეიფელის კოშკი'),
  p('კომენტარი: რესტორანი თავად კოშკზე იყო — იქიდან კოშკი, ბუნებრივია, არ ჩანდა.'),
  p('წყარო: რ. ბარტი, „ეიფელის კოშკი“ (1964)'),
  p('ავტორი: ნინო მაგალითაძე'),

  p('2.'),
  p('ახალ ზელანდიაში მცხოვრებ ამ ფრინველს ფრენა არ შეუძლია და ღამით ნადირობს. მისი სახელი ახალზელანდიელების მეტსახელადაც იქცა. დაასახელეთ ფრინველი.'),
  p('კომენტარი: ახალზელანდიელებს მთელ მსოფლიოში „კივებს“ ეძახიან.'),
  p('წყარო: Te Ara — The Encyclopedia of New Zealand, „Kiwi“'),

  p('3.'),
  p('დასარიგებელი მასალა:'),
  IMG('rId10'),
  p('დასარიგებელ მასალაზე გამოსახულ ქვაზე ერთი და იგივე დადგენილება სამი დამწერლობით არის ამოკვეთილი. 1802 წლიდან ქვა ერთ-ერთ მუზეუმში ინახება. რომელ ქალაქში?'),
  p('პასუხი: ლონდონში'),
  p('ჩათვლა: ბრიტანეთის მუზეუმში'),
  p('კომენტარი: როზეტას ქვა ბრიტანეთის მუზეუმშია. სწორედ მისი დახმარებით გაშიფრა შამპოლიონმა ეგვიპტური იეროგლიფები.'),
  p('წყარო:'),
  p('https://www.britishmuseum.org/collection/object/Y_EA24'),
  p('https://en.wikipedia.org/wiki/Rosetta_Stone'),
  p('ავტორი: გიორგი ნიმუშაძე'),

  p('4.'),
  p('დასარიგებელი მასალა:'),
  p('[ა ბ გ დ ე ვ ზ ? თ]'),
  p('დასარიგებელ მასალაზე ერთი ნიშანი გამოტოვებულია. ერთ დროს ის რიცხვ 8-საც აღნიშნავდა, მაგრამ XIX საუკუნის ბოლოს ხმარებიდან გავიდა. დაწერეთ ეს ნიშანი.'),
  p('პასუხი: ჱ (ჰე)'),
  p('კომენტარი: ქართულ ასოებს რიცხვითი მნიშვნელობაც ჰქონდა: ზ — 7, ჱ — 8, თ — 9. ჱ იმ ხუთ ასოს შორისაა, რომლებიც ანბანს XIX საუკუნის ბოლოს გამოაკლეს.'),
  p('წყარო: ვიკიპედია — „ქართული ანბანი“'),

  p('5.'),
  p('1977 წელს გაშვებულ ორ ზონდზე ოქროს ფირფიტებია დამაგრებული. მათზე ჩაწერილ მუსიკას შორისაა ჩაკ ბერის „Johnny B. Goode“ და ქართული „ჩაკრულო“. დაასახელეთ ზონდები.'),
  p('პასუხი: „ვოიაჯერი-1“ და „ვოიაჯერი-2“'),
  p('კომენტარი: „ჩაკრულო“ ოქროს ფირფიტის 27 მუსიკალური ჩანაწერიდან ერთ-ერთია.'),
  p('წყარო: NASA JPL — Voyager, The Golden Record'),
  p('1. https://voyager.jpl.nasa.gov/golden-record/'),
  p('2. https://en.wikipedia.org/wiki/Voyager_Golden_Record'),

  p('6.'),
  p('[გაფრთხილება წამკითხველს: სადგურის სახელი იკითხება „არ ე მეტიე“.]'),
  p('ამ ქალაქის მეტროს ერთ-ერთი სადგური სპილენძის ფურცლებითაა მოპირკეთებული და წყალქვეშა ნავის შიგნეულობას ჰგავს — ჟიულ ვერნის პატივსაცემად. დაასახელეთ ქალაქი.'),
  p('პასუხი: პარიზი'),
  p('კომენტარი: სადგური „Arts et Métiers“ „ნაუტილუსის“ სტილში 1994 წელს გააფორმეს.'),
  p('წყარო: RATP — Arts et Métiers'),

  p('7.'),
  p('ტომას მორმა თავისი წიგნის სათაური ბერძნული სიტყვებისგან შექმნა — დაახლოებით „ადგილი, რომელიც არსად არის“. დაასახელეთ წიგნი.'),
  p('პასუხი: „უტოპია“'),
  p('კომენტარი: ou — „არა“, tópos — „ადგილი“. წიგნი 1516 წელს გამოიცა.'),
  p('წყარო: Encyclopaedia Britannica — Utopia'),

  p('8.'),
  p('1928 წლის სექტემბერში შვებულებიდან დაბრუნებულმა მეცნიერმა შენიშნა, რომ პეტრის ერთ-ერთ ჯამზე, ობის გარშემო, ბაქტერიები აღარ იზრდებოდა. რა აღმოაჩინა მან?'),
  p('პასუხი: პენიცილინი'),
  p('კომენტარი: მეცნიერი — ალექსანდრე ფლემინგი. 1945 წელს ნობელის პრემია მიიღო.'),
  p('წყარო: nobelprize.org — Alexander Fleming'),
  IMG('rId11'),

  p('9.'),
  p('ტრიპლეტი. დაასახელეთ სამი გამოგონება.'),
  p('ა. ბართოლომეო კრისტოფორიმ მას „gravicembalo col piano e forte“ უწოდა.'),
  p('ბ. ჟორჟ დე მესტრალმა ის ძაღლის ბეწვზე მიკრული ეკლიანი ნაყოფის შესწავლის შემდეგ შექმნა.'),
  p('გ. კარელ ჩაპეკის პიესამ ეს სიტყვა 1920 წელს გაავრცელა.'),
  p('პასუხი: ა. ფორტეპიანო; ბ. ველკრო; გ. რობოტი'),
  p('ჩათვლა: ა. პიანინო, როიალი; ბ. „ლიპუჩკა“'),
  p('კომენტარი: სამივე სახელი გამოგონების თვისებას აღწერს.'),
  p('წყარო: Encyclopaedia Britannica'),

  p('10.'),
  p('[დასარიგებელი მასალა:'),
  p('„___!“ — წამოიძახა მან და ქუჩაში გავარდა.]'),
  p('ლეგენდის თანახმად, აბაზანაში ჩაწოლილი ბერძენი მეცნიერი ამ სიტყვის ძახილით გავარდა ქუჩაში. შეავსეთ გამოტოვებული სიტყვა.'),
  p('პასუხი: „ევრიკა“'),
  p('კომენტარი: არქიმედე მიხვდა, როგორ შეემოწმებინა მეფე ჰიერონის გვირგვინი.'),
  p('წყარო: ვიტრუვიუსი, „ათი წიგნი არქიტექტურაზე“, IX'),

  p('11.'),
  p('ამ ქვეყნის დროშა ერთადერთია მსოფლიოში, რომელიც ოთხკუთხა არ არის. დაასახელეთ ქვეყანა.'),
  p('პასუხი: ნეპალი'),
  p('კომენტარი: დროშა ორი ერთმანეთზე დადებული სამკუთხედისგან შედგება.'),
  p('წყარო: Encyclopaedia Britannica — Flag of Nepal'),

  p('12.'),
  p('ეს ქიმიური ელემენტი ოთახის ტემპერატურაზე თხევადი ლითონია და დიდხანს თერმომეტრებში გამოიყენებოდა. დაასახელეთ ელემენტი.'),
  p('პასუხი: ვერცხლისწყალი'),
  p('ჩათვლა: Hg, მერკური'),
  p('კომენტარი: დღეს ვერცხლისწყლიანი თერმომეტრები ბევრ ქვეყანაში აკრძალულია.'),
  p('წყარო: Royal Society of Chemistry — Mercury'),
].join('');

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

const zip = new JSZip();
zip.file(
  '[Content_Types].xml',
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
);
zip.file(
  '_rels/.rels',
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
);
zip.file(
  'word/_rels/document.xml.rels',
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId10" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/><Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.png"/></Relationships>',
);
zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr/></w:body></w:document>`);
zip.file('word/media/image1.png', png(640, 400, [[58, 55, 51], [90, 85, 77], [163, 156, 144], [90, 85, 77], [58, 55, 51]]));
zip.file('word/media/image2.png', png(480, 300, [[242, 179, 61], [244, 241, 234], [242, 179, 61]]));

zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }).then((buf) => {
  fs.mkdirSync('fixtures', { recursive: true });
  fs.writeFileSync('fixtures/demo-pack.docx', buf);
  console.log('fixtures/demo-pack.docx', buf.length, 'bytes');
});
