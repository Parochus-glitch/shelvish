//! Which game of a console's part of the LaunchBox index a title means: main/covers.js's gameInfoRaw, lookupNames,
//! matchName and matchTitle, answered for a whole console at once and away from the app's main process. The two must
//! give the same answers (linux/ci/lbmatch-test.js compares them): change one, change the other.
use std::collections::{HashMap, HashSet};

use serde::Serialize;

use crate::lbindex::{norm, Game, GameImage, ShardFile};

#[derive(Serialize)]
pub struct Hit<'a> {
    pub game: &'a Game,
    pub images: &'a [GameImage],
}

// JavaScript's \s: Rust's White_Space, plus U+FEFF, less U+0085
fn is_space(c: char) -> bool {
    c == '\u{feff}' || (c != '\u{85}' && c.is_whitespace())
}
fn is_dash(c: char) -> bool {
    matches!(c, '-' | '–' | '—' | ':' | '+' | '&')
}
fn is_word(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

const EDITIONS: [&str; 11] = [
    "nintendo switch 2 edition",
    "switch 2 edition",
    "ns2 edition",
    "definitive edition",
    "complete edition",
    "deluxe edition",
    "game of the year",
    "goty",
    "dlc",
    "all dlc",
    "with dlc",
];

/// The title up to its first edition words (EDITION_RE), or all of it when there are none.
fn cut_edition(t: &str) -> &str {
    let b = t.as_bytes();
    let starts = |i: usize| {
        (i == 0 || !is_word(b[i - 1]))
            && EDITIONS.iter().any(|e| {
                let end = i + e.len();
                end <= b.len()
                    && b[i..end].eq_ignore_ascii_case(e.as_bytes())
                    && (end == b.len() || !is_word(b[end]))
                    && !t[end..].contains(['\n', '\r', '\u{2028}', '\u{2029}'])
            })
    };
    match (0..b.len()).find(|&i| starts(i)) {
        Some(i) => {
            let head = t[..i].trim_end_matches(is_space);
            head.strip_suffix(is_dash).map_or(head, |h| h.trim_end_matches(is_space))
        }
        None => t,
    }
}

/// The names a game may be listed under: its own title, then without its edition words.
fn lookup_names(title: &str) -> Vec<String> {
    fn add(out: &mut Vec<String>, t: &str) {
        let t = t.trim_end_matches(|c| is_space(c) || is_dash(c)).trim_matches(is_space);
        if !t.is_empty() && !out.iter().any(|x| norm(x) == norm(t)) {
            out.push(t.to_string());
        }
    }
    let mut out = Vec::new();
    add(&mut out, title);
    let mut t = title;
    for _ in 0..3 {
        let u = cut_edition(t);
        if u == t || u.trim_matches(is_space).is_empty() {
            break;
        }
        t = u;
        add(&mut out, t);
    }
    out
}

/// A file name that says nothing about the game ("disc", "xbox 360 game 4d5307e6").
fn is_generic(title: &str) -> bool {
    let t = title.to_ascii_lowercase();
    matches!(t.as_str(), "dvd" | "disc" | "game" | "image" | "iso" | "default")
        || t.strip_prefix("xbox 360 game ").is_some_and(|id| id.len() == 8 && id.bytes().all(|b| b.is_ascii_hexdigit()))
}

// (in the order the JavaScript tries them: "disney pixar" before "disney")
const BRANDS: [&str; 19] = [
    "disney s", "disneys", "disney pixar", "disney", "pixar", "nickelodeon", "nick", "mtv", "cartoon network", "dreamworks",
    "activision", "ea sports", "ea", "sega", "capcom", "konami", "ubisoft", "thq", "namco",
];

/// A normalised name without the (at most two) brand names in front of it.
fn unbrand(n: &str) -> &str {
    let mut y = n;
    for _ in 0..2 {
        if let Some(rest) = BRANDS.iter().find_map(|b| y.strip_prefix(b)?.strip_prefix(' ')) {
            y = rest;
        }
    }
    y
}

fn words(n: &str) -> impl Iterator<Item = &str> {
    n.split(' ').filter(|w| !w.is_empty())
}
fn tight(n: &str) -> String {
    n.replace(' ', "")
}
fn without_and(n: &str) -> String {
    words(n).filter(|w| *w != "and").collect::<Vec<_>>().join(" ")
}
/// A number, in digits or Roman: "Pikmin" must not stand in for "Pikmin 2".
fn is_number(w: &str) -> bool {
    w.bytes().all(|b| b.is_ascii_digit()) || w.bytes().all(|b| matches!(b, b'i' | b'v' | b'x'))
}

pub struct Matcher<'a> {
    shard: &'a ShardFile,
    by_name: HashMap<String, &'a Game>, // normalised names, with and without spaces: the entry with the most pictures
    fuzzy: HashMap<String, Option<&'a Game>>,
}

impl<'a> Matcher<'a> {
    pub fn new(shard: &'a ShardFile) -> Self {
        let mut m = Matcher { shard, by_name: HashMap::new(), fuzzy: HashMap::new() };
        for g in &shard.games {
            for key in [g.n.clone(), tight(&g.n)] {
                let had = m.by_name.get(&key).copied();
                if had.is_none_or(|a| m.images(g).len() > m.images(a).len()) {
                    m.by_name.insert(key, g);
                }
            }
        }
        m
    }

    fn images(&self, g: &Game) -> &'a [GameImage] {
        self.shard.images.get(&g.id).map_or(&[], Vec::as_slice)
    }
    /// How much box art an entry has: the tie-breaker between entries.
    fn art(&self, g: &Game) -> usize {
        self.images(g).iter().filter(|i| i.r#type.starts_with("Box - ") || i.r#type == "Disc").count()
    }
    /// The first entry with the most box art among those a test picks.
    fn richest(&self, pick: impl Fn(&Game) -> bool) -> Option<&'a Game> {
        self.shard.games.iter().filter(|g| pick(g)).reduce(|a, b| if self.art(b) > self.art(a) { b } else { a })
    }

    /// For box art (covers.js launchboxMatch): the matcher alone, which has no answer for a generic file name ("disc").
    pub fn find_art(&self, title: &str) -> Option<Hit<'a>> {
        self.match_name(title).map(|game| Hit { game, images: self.images(game) })
    }

    /// For a game's details (covers.js gameInfo): the name as it's listed first, then the matcher.
    pub fn find(&mut self, title: &str) -> Option<Hit<'a>> {
        let n = norm(title);
        if n.is_empty() {
            return None; // no Latin letters or digits: every such name is "" here
        }
        let game = match self.by_name.get(&n).or_else(|| self.by_name.get(&tight(&n))) {
            Some(g) => Some(*g),
            None => match self.fuzzy.get(&n) {
                Some(g) => *g,
                None => {
                    let g = self.match_name(title);
                    self.fuzzy.insert(n, g);
                    g
                }
            },
        }?;
        Some(Hit { game, images: self.images(game) })
    }

    fn match_name(&self, title: &str) -> Option<&'a Game> {
        let names = lookup_names(title);
        let (first, others) = names.split_first()?;
        self.match_title(first, false).or_else(|| others.iter().find_map(|t| self.match_title(t, true)))
    }

    fn match_title(&self, title: &str, exact_only: bool) -> Option<&'a Game> {
        if is_generic(title) {
            return None;
        }
        let want = norm(title);
        if want.is_empty() {
            return None;
        }
        let want_tight = tight(&want);
        let exact = self.richest(|g| g.n == want).or_else(|| self.richest(|g| tight(&g.n) == want_tight));
        if exact.is_some() || exact_only {
            return exact;
        }
        let want2 = unbrand(&want);
        if want2 != want {
            if let Some(g) = self.richest(|g| g.n == want2 || unbrand(&g.n) == want2) {
                return Some(g);
            }
        }
        let no_and = without_and(&want);
        if no_and != want {
            if let Some(g) = self.richest(|g| without_and(&g.n) == no_and) {
                return Some(g);
            }
        }
        self.closest(want2)
    }

    /// Close calls: one name is the other plus a few words, or nearly the same words.
    fn closest(&self, want: &str) -> Option<&'a Game> {
        let want_words: Vec<&str> = words(want).collect();
        let want_set: HashSet<&str> = want_words.iter().copied().collect();
        let (mut best, mut best_score) = (None, 0.0);
        for g in &self.shard.games {
            let mut score = score(want, &want_words, &want_set, &g.n);
            if score != 0.0 && self.art(g) == 0 {
                score -= 0.05; // an entry without pictures only wins when nothing else is close
            }
            if score > best_score {
                best_score = score;
                best = Some(g);
            }
        }
        best
    }
}

fn score(want: &str, want_words: &[&str], want_set: &HashSet<&str>, name: &str) -> f64 {
    let after = |long: &str, short: &str| long.strip_prefix(short).is_some_and(|r| r.starts_with(' '));
    if after(name, want) || after(want, name) {
        let extra = if name.len() > want.len() { &name[want.len()..] } else { &want[name.len()..] };
        return if words(extra).any(is_number) { 0.0 } else { 0.9 - name.len().abs_diff(want.len()) as f64 / 200.0 };
    }
    let theirs: Vec<&str> = words(name).collect();
    if theirs.is_empty() {
        return 0.0;
    }
    let extra: Vec<&str> = theirs.iter().copied().filter(|w| !want_set.contains(w)).collect();
    let all = want_set.len() + extra.iter().collect::<HashSet<_>>().len();
    let same = (theirs.len() - extra.len()) as f64 / all as f64;
    if same >= 0.75 {
        return same;
    }
    // ours is theirs minus a few filler words, in the same order
    if want_set.len() >= 3 && extra.len() <= 3 && !extra.iter().any(|w| is_number(w)) {
        let mut left = want_words.iter().peekable();
        for w in &theirs {
            left.next_if(|x| *x == w);
        }
        if left.peek().is_none() {
            return 0.8 - extra.len() as f64 * 0.03;
        }
    }
    0.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shard(names: &[(&str, usize)]) -> ShardFile {
        let json = serde_json::json!({ "v": 8, "plat": "Test",
            "games": names.iter().enumerate().map(|(i, (n, _))| serde_json::json!({ "id": i.to_string(), "name": n, "n": norm(n) })).collect::<Vec<_>>(),
            "images": names.iter().enumerate().map(|(i, (_, k))| (i.to_string(), serde_json::json!(vec![serde_json::json!({ "type": "Box - Front", "region": "", "file": "x.jpg" }); *k]))).collect::<serde_json::Map<_, _>>() });
        serde_json::from_value(json).unwrap()
    }
    fn found(names: &[(&str, usize)], title: &str) -> Option<String> {
        let s = shard(names);
        let mut m = Matcher::new(&s);
        m.find(title).map(|h| format!("{}#{}", h.game.name, h.game.id))
    }

    #[test]
    fn edition_words_are_cut_with_the_dash_before_them() {
        assert_eq!(cut_edition("Zelda – Nintendo Switch 2 Edition"), "Zelda");
        assert_eq!(cut_edition("Hades with DLC [v2]"), "Hades");
        assert_eq!(cut_edition("Fallout: GOTY"), "Fallout");
        assert_eq!(cut_edition("Mydlc Racer"), "Mydlc Racer");
        assert_eq!(lookup_names("Skyrim - Complete Edition + DLC"), ["Skyrim - Complete Edition + DLC", "Skyrim"]);
    }

    #[test]
    fn exact_names_take_the_entry_with_the_most_pictures() {
        assert_eq!(found(&[("Paper Mario", 0), ("Paper Mario", 2), ("Paper Mario", 2)], "paper mario").unwrap(), "Paper Mario#1");
        assert_eq!(found(&[("Mega Man", 1)], "MegaMan").unwrap(), "Mega Man#0");
    }

    #[test]
    fn close_calls_never_swap_a_numbered_game() {
        assert_eq!(found(&[("Pikmin 2", 1)], "Pikmin"), None);
        assert_eq!(found(&[("Metroid Prime 4: Beyond - Deluxe", 1)], "Metroid Prime 4 Beyond").unwrap(), "Metroid Prime 4: Beyond - Deluxe#0");
        assert_eq!(found(&[("Finding Nemo", 1)], "Disney-Pixar Finding Nemo").unwrap(), "Finding Nemo#0");
        assert_eq!(found(&[("Mario & Sonic at the Rio 2016 Olympic Games", 1)], "Mario and Sonic Rio 2016").unwrap(), "Mario & Sonic at the Rio 2016 Olympic Games#0");
        assert_eq!(found(&[("Disc Jam", 1)], "disc"), None);
    }
}
