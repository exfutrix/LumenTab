// Zero-dependency Chinese pinyin initial & full-pinyin matcher for common web/workbench vocabulary
const CHAR_PINYIN: Record<string, string> = {
    哔: 'bi',
    哩: 'li',
    站: 'zhan',
    微: 'wei',
    博: 'bo',
    信: 'xin',
    知: 'zhi',
    乎: 'hu',
    百: 'bai',
    度: 'du',
    淘: 'tao',
    宝: 'bao',
    京: 'jing',
    东: 'dong',
    豆: 'dou',
    瓣: 'ban',
    掘: 'jue',
    金: 'jin',
    网: 'wang',
    易: 'yi',
    腾: 'teng',
    讯: 'xun',
    谷: 'gu',
    歌: 'ge',
    必: 'bi',
    应: 'ying',
    油: 'you',
    管: 'guan',
    小: 'xiao',
    红: 'hong',
    书: 'shu',
    笔: 'bi',
    记: 'ji',
    文: 'wen',
    档: 'dang',
    学: 'xue',
    习: 'xi',
    工: 'gong',
    作: 'zuo',
    开: 'kai',
    发: 'fa',
    代: 'dai',
    码: 'ma',
    仓: 'cang',
    库: 'ku',
    云: 'yun',
    盘: 'pan',
    邮: 'you',
    箱: 'xiang',
    翻: 'fan',
    译: 'yi',
    天: 'tian',
    气: 'qi',
    新: 'xin',
    闻: 'wen',
    日: 'ri',
    历: 'li',
    音: 'yin',
    乐: 'yue',
    视: 'shi',
    频: 'pin',
    设: 'she',
    计: 'ji',
    置: 'zhi',
    专: 'zhuan',
    注: 'zhu',
    具: 'ju',
    签: 'qian',
    标: 'biao',
    首: 'shou',
    页: 'ye',
    搜: 'sou',
    索: 'suo',
    聊: 'liao',
    图: 'tu',
    片: 'pian',
    地: 'di',
    深: 'shen',
    求: 'qiu',
    人: 'ren',
    智: 'zhi',
    能: 'neng',
    论: 'lun',
    坛: 'tan',
    社: 'she',
    区: 'qu',
    课: 'ke',
    程: 'cheng',
    在: 'zai',
    线: 'xian',
    购: 'gou',
    物: 'wu',
    银: 'yin',
    行: 'hang',
    支: 'zhi',
    付: 'fu',
    中: 'zhong',
    国: 'guo',
    官: 'guan',
    方: 'fang',
    项: 'xiang',
    目: 'mu',
    平: 'ping',
    台: 'tai',
    系: 'xi',
    统: 'tong',
    服: 'fu',
    务: 'wu',
    器: 'qi',
    数: 'shu',
    据: 'ju',
    教: 'jiao',
    查: 'cha',
    看: 'kan',
    编: 'bian',
    辑: 'ji',
    下: 'xia',
    载: 'zai',
    雨: 'yu',
    夜: 'ye',
    营: 'ying',
    火: 'huo',
    山: 'shan',
    间: 'jian',
    溪: 'xi',
    听: 'ting',
    海: 'hai',
    清: 'qing',
    晨: 'chen',
    细: 'xi',
    河: 'he',
    流: 'liu',
    波: 'bo',
    浪: 'lang',
    水: 'shui',
    滴: 'di',
    丛: 'cong',
    林: 'lin',
    树: 'shu',
    叶: 'ye',
    篝: 'gou',
    组: 'zu',
    生: 'sheng',
    活: 'huo',
    娱: 'yu',
    常: 'chang',
    用: 'yong',
}

function toPinyinParts(text: string): { initials: string; full: string } {
    let initials = ''
    let full = ''
    for (const ch of text) {
        const lower = ch.toLowerCase()
        const mapped = CHAR_PINYIN[ch]
        if (mapped) {
            initials += mapped[0]
            full += mapped
        } else if (/[a-z0-9]/.test(lower)) {
            initials += lower
            full += lower
        }
    }
    if (text.includes('哔哩哔哩')) {
        return { initials: initials + ' bz bilibili', full: full + ' bilibili' }
    }
    return { initials, full }
}

export function matchesWithPinyin(
    target: string,
    query: string,
): { matched: boolean; score: number } {
    const q = query.trim().toLowerCase()
    if (!q) return { matched: false, score: 0 }

    const t = target.toLowerCase()
    if (t === q) return { matched: true, score: 1000 }
    if (t.startsWith(q)) return { matched: true, score: 860 - Math.min(80, t.length) }
    const directIdx = t.indexOf(q)
    if (directIdx !== -1) {
        return { matched: true, score: 740 - Math.min(120, directIdx * 4) }
    }

    const { initials, full } = toPinyinParts(target)
    if (initials.includes(q)) {
        return { matched: true, score: 690 }
    }
    if (full.includes(q)) {
        return { matched: true, score: 640 }
    }

    let qi = 0
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
        if (t[ti] === q[qi]) qi++
    }
    if (qi === q.length) {
        return { matched: true, score: 420 }
    }

    return { matched: false, score: 0 }
}
