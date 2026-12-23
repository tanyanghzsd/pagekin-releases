// Preview lines are original illustrations for comparison. Only direction
// text, never sample plot or character names, is sent as the selected voice.
export const cards = [
  {
    id: 'plain', color: '#52867e',
    path: 'M4 17 15.5 5.5a2.12 2.12 0 0 1 3 3L7 20H4z M13.5 7.5l3 3 M11 20h9',
    name: ['白描写实', 'Plain realism'],
    sample: ['门响了两声。他放下碗，去门后拿伞。', 'Two knocks. He set his bowl down and reached for the umbrella.'],
    voice: [
      '用日常词和准确的动词写人。按人物所见所做推进，每场挑一两处能看出生活处境的物件。叙述长短相间，对话保留自然停顿。情绪放在动作和话外音里，转场落在具体的时间或地点。',
      'Use familiar words and exact verbs. Follow what people notice and do. Choose one or two objects that reveal how they live. Vary sentence length and let speech pause naturally. Place emotion in actions and subtext. Anchor scene changes in time or place.'
    ]
  },
  {
    id: 'classic', color: '#697c54',
    path: 'M2 18 9 6l6 12 M11.8 11.6 15 7l7 11H2 M6.7 10l2.3 1.5 2.2-1.6 M16 3h.01',
    name: ['古典雅韵', 'Classical grace'],
    sample: ['檐雨未歇，叩门声又起。灯花结了两回。', 'Rain still threaded the eaves. Another knock, another blossom of soot on the wick.'],
    voice: [
      '以清浅的白话作底，择要用古雅词和短对句。借风物、器用与礼数透出人物关系。称谓随身份亲疏而变，场景衔接可借声响或光影。长句铺景，短句收意，关键时刻留白。',
      'Write graceful, accessible prose with occasional balanced clauses. Reveal relationships through manners, objects and forms of address. Bridge scenes through shifts of light or sound. Let longer lines establish a place, then resolve the thought in a few words.'
    ]
  },
  {
    id: 'noir', color: '#586b99',
    path: 'M18.5 10.5a8 8 0 1 1-16 0 8 8 0 1 1 16 0z M16.3 16.3 22 22 M7 10.5A3.5 3.5 0 0 1 10.5 7',
    name: ['冷峻悬疑', 'Quiet suspense'],
    sample: ['敲门声停了。猫眼里，那只眼睛还在。', 'The knocking stopped. The eye on the other side of the peephole stayed.'],
    voice: [
      '把信息限制在当前视角能确认的范围。先写一件寻常事，再让声音、时序或位置出现细微偏差。对话简短，回答可以有所保留。逼近危险时压短句子，把判断留给读者，线索应当回看可证。',
      'Stay within what the viewpoint character can verify. Establish a routine, then disturb it with a detail of sound, timing or position. Keep replies spare and guarded. Shorten sentences as danger closes in. Let the reader infer from clues that stand up to a second reading.'
    ]
  },
  {
    id: 'warm', color: '#bd873c',
    path: 'M4 10h13v4a6 6 0 0 1-6 6h-1a6 6 0 0 1-6-6z M17 11h1.5a3 3 0 0 1 0 6H17 M8 3c-2 2 2 2 0 4 M13 3c-2 2 2 2 0 4',
    name: ['温暖日常', 'Everyday warmth'],
    sample: ['听见敲门声，奶奶往灶里添了把柴。粥还热着。', 'At the knock, Gran fed the fire another stick. The porridge was still warm.'],
    voice: [
      '从人物手边的小事进入场景，写清味道、温度和触感中最贴切的一处。用照料、分工和熟人间的玩笑传达亲近。语速从容，给琐事一点篇幅，也让每次交谈带来细微变化。',
      'Enter through an everyday task. Choose a precise smell, temperature or texture. Convey affection through care, shared work and familiar jokes. Give small routines room to breathe and let each exchange change something between the characters.'
    ]
  },
  {
    id: 'adventure', color: '#bf644a',
    path: 'M14 2 4 14h7l-1 8 10-13h-7z',
    name: ['热血冒险', 'High adventure'],
    sample: ['第三拳砸在门上。他拔刀，一脚踹开了门。', 'A third blow shook the door. He drew his blade and kicked it open.'],
    voice: [
      '尽早交代眼前目标与阻碍。用明确的空间关系和连续动作写交锋，一次选择紧跟一个可见后果。攻守转换时用短句，间隙稍放慢，写代价和同伴反应。把最有力量的台词留给真正的抉择。',
      'Establish the immediate goal and obstacle early. Choreograph action with clear positions and visible consequences. Use short lines at reversals. Slow down between clashes to register the cost and the reactions of allies. Save emphatic dialogue for real decisions.'
    ]
  },
  {
    id: 'humor', color: '#ac7c35',
    path: 'M21 11a9 8 0 1 1-17 3l-1 6 5-2 M21 11a9 8 0 0 0-18 0 M8 10h.1 M16 10h.1 M9 13q3 3 6 0',
    name: ['轻松诙谐', 'Dry wit'],
    sample: ['敲门的人说来还伞。伞我认得，人得想想。', 'My visitor had come to return an umbrella. I recognized the umbrella.'],
    voice: [
      '用自然口语和一本正经的叙述制造反差。先建立读者的预期，换一个具体细节轻轻翻转。让人物各有自己的逻辑和说话节拍，笑点后及时收住。遇到伤痛或危险时给真实情绪留出空间。',
      'Build contrast through conversational speech and a straight-faced narrator. Set an expectation and turn it with a specific detail. Give each speaker a distinct logic and timing. Move on after the punchline. Allow pain and danger their full emotional weight.'
    ]
  },
  {
    id: 'intimate', color: '#b66780',
    path: 'M12 20 4 12a5.3 5.3 0 0 1 7.5-7.5l.5.5.5-.5A5.3 5.3 0 0 1 20 12z',
    name: ['细腻言情', 'Intimate romance'],
    sample: ['隔了七年，他敲门还是两轻一重。她没敢应。', 'Seven years later, his knock was still two soft taps and a hard one. She held her tongue.'],
    voice: [
      '紧贴视角人物的知觉，让目光、距离和下意识的习惯呈现关系变化。对白里给欲言又止和误解留位置。情绪转折时放慢叙述，选一件彼此熟悉的小事承接旧意。各人有自己的意愿和边界。',
      'Stay close to the viewpoint character’s perceptions. Use distance, gaze and involuntary habits to register a changing relationship. Allow hesitation and misreading in dialogue. Slow at emotional turns and let a shared detail carry a memory. Respect each person’s agency.'
    ]
  },
  {
    id: 'speculative', color: '#806ca6',
    path: 'M19 12a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M5.5 9C-7 19 8 20 20 11c4-4 2-6-3-5 M10 9h.1',
    name: ['冷感科幻', 'Speculative fiction'],
    sample: ['舱门外响起敲击声。气压表仍指着零。', 'A knock travelled through the airlock. The pressure gauge still read zero.'],
    voice: [
      '从人物操作和环境反馈切入，用清晰的因果关系呈现技术限制。术语保持一致，首次出现时借用途说明。叙述克制，关键异常用可感知的细节呈现。把宏大尺度落到人物当下需要付出的代价上。',
      'Start with an operation and its feedback. Convey technical limits through cause and effect. Keep terms consistent and reveal their purpose through use. Describe anomalies in observable detail. Ground vast scales in the immediate cost to an individual.'
    ]
  }
]

export const exclusions = [
  ['动作和对白已表达的情绪，旁白不再重复解释。', 'Do not restate emotions already clear from action or dialogue.'],
  ['同一处描写不堆叠近义形容词、比喻或感叹。', 'Avoid piling synonyms, similes or exclamations onto the same detail.'],
  ['避免连续套用相同的句式、段首和转场套话。', 'Avoid repeated sentence patterns, paragraph openings and stock transitions.'],
  ['不让角色为了交代背景，互相复述双方都知道的事。', 'Do not make speakers recite shared knowledge for exposition.'],
  ['保持叙事视角，不泄露当前视角无从得知的事实或内心。', 'Do not reveal facts or thoughts beyond the established point of view.'],
  ['段尾不强加道理、剧情总结或预告式悬念。', 'Do not tack morals, recaps or artificial teasers onto paragraph endings.']
]
