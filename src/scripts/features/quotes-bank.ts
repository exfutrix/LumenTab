import type { Quote } from '../../types/shared.ts'

export const ZH_QUOTES: Quote[] = [
    { content: '行百里者半九十。', author: '《战国策》' },
    { content: '不积跬步，无以至千里；不积小流，无以成江海。', author: '荀子' },
    { content: '学而不思则罔，思而不学则殆。', author: '《论语》' },
    { content: '静而后能安，安而后能虑，虑而后能得。', author: '《大学》' },
    { content: '万物皆有裂痕，那是光照进来的地方。', author: '莱昂纳德·科恩' },
    { content: '保持饥饿，保持愚蠢。', author: '史蒂夫·乔布斯' },
    { content: '凡事预则立，不预则废。', author: '《礼记》' },
    { content: '纸上得来终觉浅，绝知此事要躬行。', author: '陆游' },
    { content: '非淡泊无以明志，非宁静无以致远。', author: '诸葛亮' },
    { content: '日拱一卒，功不唐捐。', author: '胡适' },
    { content: '知行合一，止于至善。', author: '王阳明' },
    { content: '慢慢来，比较快。', author: '李宗盛' },
    { content: '与其等待风暴过去，不如学会在雨中起舞。', author: '维维安·格林' },
    { content: '简单的事重复做，你就是专家；重复的事用心做，你就是赢家。', author: '佚名' },
    { content: '专注当下，时间自会给出答案。', author: 'LumenTab' },
    { content: '心有所向，无问西东。', author: '《清华大学校歌》' },
    { content: '流水不争先，争的是滔滔不绝。', author: '《道德经》化用' },
    { content: '你所热爱的，终将照亮你前行的路。', author: 'LumenTab' },
    { content: '大道至简，实干为要。', author: '佚名' },
    { content: '真正的平静，不是避开车马喧嚣，而是在心中修篱种菊。', author: '林徽因' },
    { content: '读书破万卷，下笔如有神。', author: '杜甫' },
    { content: '天道酬勤，厚德载物。', author: '《周易》' },
    { content: '不畏浮云遮望眼，自缘身在最高层。', author: '王安石' },
    { content: '每一个不曾起舞的日子，都是对生命的辜负。', author: '尼采' },
]

export const EN_QUOTES: Quote[] = [
    { content: 'Simplicity is the ultimate sophistication.', author: 'Leonardo da Vinci' },
    { content: 'Well begun is half done.', author: 'Aristotle' },
    { content: 'Focus is a matter of deciding what things you are not going to do.', author: 'John Carmack' },
    { content: 'The obstacle is the way.', author: 'Marcus Aurelius' },
    { content: 'Make it work, make it right, make it fast.', author: 'Kent Beck' },
    { content: 'Quiet the mind, and the soul will speak.', author: 'Ma Jaya Sati Bhagavati' },
    { content: 'Less, but better.', author: 'Dieter Rams' },
    { content: 'Do what you can, with what you have, where you are.', author: 'Theodore Roosevelt' },
    { content: 'Progress over perfection.', author: 'Unknown' },
    { content: 'What we think, we become.', author: 'Buddha' },
    { content: 'Stay hungry, stay foolish.', author: 'Stewart Brand' },
    {
        content: 'The best time to plant a tree was 20 years ago. The second best time is now.',
        author: 'Chinese Proverb',
    },
    { content: 'Small steps every day add up to big results.', author: 'Unknown' },
    { content: 'Clarity precedes mastery.', author: 'Robin Sharma' },
    { content: 'Action cures fear.', author: 'David J. Schwartz' },
    { content: 'Nature does not hurry, yet everything is accomplished.', author: 'Lao Tzu' },
    { content: 'Done is better than perfect.', author: 'Sheryl Sandberg' },
    { content: 'Attention is the rarest and purest form of generosity.', author: 'Simone Weil' },
    {
        content: 'You do not rise to the level of your goals. You fall to the level of your systems.',
        author: 'James Clear',
    },
    { content: 'In the midst of chaos, there is also opportunity.', author: 'Sun Tzu' },
    {
        content:
            'Perfection is achieved not when there is nothing more to add, but when there is nothing left to take away.',
        author: 'Antoine de Saint-Exupery',
    },
    { content: 'Where focus goes, energy flows.', author: 'Tony Robbins' },
    { content: 'Build quietly, ship reliably.', author: 'LumenTab' },
    { content: 'The things that we love tell us what we are.', author: 'Thomas Aquinas' },
]

export function getLocalQuotes(lang: string): Quote[] {
    const src = lang.toLowerCase().startsWith('zh') ? ZH_QUOTES : EN_QUOTES
    return src.map((q) => ({ ...q }))
}
