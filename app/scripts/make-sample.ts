// Creates the sample project + placeholder images so the P1 milestone
// ("1 script + 1 reference + hand-assigned images -> finished video")
// can be exercised with: npm run sample && npm run build-video

import { promises as fs } from 'fs';
import path from 'path';
import { splitSentences } from '../lib/split';
import { newProject, saveProject } from '../lib/projectStore';
import type { Beat } from '../lib/types';

const SCRIPT = `Ngày xưa, ở một làng chài nhỏ ven biển miền Trung, có một ông lão sống một mình. Mỗi sáng, ông ra khơi từ lúc 4h30 khi cả làng còn say ngủ. Người ta nói rằng suốt 40 năm, ông chưa bỏ một ngày biển nào. Nhưng vào năm 1998, một cơn bão lớn đã thay đổi tất cả. Chiếc thuyền của ông bị sóng đánh vỡ, trôi dạt hơn 15 km. Ba ngày sau, dân làng tìm thấy ông trên một hòn đảo nhỏ, vẫn sống. Từ đó, ông không ra khơi nữa, mà ngồi kể chuyện biển cho lũ trẻ trong làng. Và câu chuyện của ông, đến hôm nay, vẫn được kể lại bên bờ biển ấy.`;

const PALETTES = [
  ['#0f2027', '#2c5364'],
  ['#42275a', '#734b6d'],
  ['#141e30', '#243b55'],
  ['#2b5876', '#4e4376'],
];

function svgPlaceholder(index: number, label: string): string {
  const [c1, c2] = PALETTES[index % PALETTES.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/>
      <stop offset="1" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#g)"/>
  <circle cx="${480 + index * 240}" cy="420" r="180" fill="rgba(255,255,255,0.08)"/>
  <circle cx="${1440 - index * 180}" cy="700" r="260" fill="rgba(255,255,255,0.05)"/>
  <text x="960" y="580" font-family="Arial" font-size="200" font-weight="bold"
        fill="rgba(255,255,255,0.25)" text-anchor="middle">${label}</text>
</svg>`;
}

async function main() {
  const publicImages = path.join(process.cwd(), 'public', 'images');
  await fs.mkdir(publicImages, { recursive: true });

  const sentences = splitSentences(SCRIPT);

  // Grouping shows both modes: most beats 1 cue/1 image, one beat holds
  // an image across two sentences (multi-cue).
  const groups: string[][] = [];
  for (let i = 0; i < sentences.length; i++) {
    if (i === 4) groups[groups.length - 1].push(sentences[i]); // beat giữ ảnh qua 2 câu
    else groups.push([sentences[i]]);
  }

  const beats: Beat[] = [];
  for (let g = 0; g < groups.length; g++) {
    const imgFile = `sample-${g + 1}.svg`;
    await fs.writeFile(path.join(publicImages, imgFile), svgPlaceholder(g, `${g + 1}`));
    beats.push({
      id: `beat-${g + 1}`,
      image: { src: `images/${imgFile}`, focalPoint: { x: 0.5, y: 0.45 } },
      kenBurns: {
        from: g % 2 === 0 ? 100 : 115,
        to: g % 2 === 0 ? 115 : 100,
        direction: (['none', 'left', 'right', 'up'] as const)[g % 4],
      },
      cues: groups[g].map((text, c) => ({
        id: `cue-${g + 1}-${c + 1}`,
        text,
        audioSrc: null,
        durationSec: 0,
      })),
    });
  }

  const project = newProject('sample', 'Ông lão làng chài (sample)');
  project.script = SCRIPT;
  project.beats = beats;
  await saveProject(project);

  console.log(`[sample] ${beats.length} beats, ${sentences.length} cues -> data/projects/sample.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
