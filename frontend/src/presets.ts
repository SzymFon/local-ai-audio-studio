export const SFX_IDEAS: Record<string, string> = {
  Combat: 'Heavy punch landing on leather armour, dull body impact', Footsteps: 'Leather boots walking on gravel, slow steady pace, close microphone',
  Weapons: 'Steel sword drawn from a scabbard, sharp metallic ring', Magic: 'Fireball spell cast, rising whoosh into a crackling burst',
  Creatures: 'Large wolf growling, low and threatening, close up', Environment: 'Old wooden door creaking open slowly in a stone hall',
  Interactions: 'Wooden chest unlocking and its lid opening', UI: 'Short soft click for a menu button, clean and dry',
  Items: 'Handful of gold coins dropped into a leather pouch', Foley: 'Thick wool cloak rustling with quick movement',
}
export interface Preset { name: string; prompt: string; duration: number }
export const MUSIC_PRESETS: (Preset & { genre: string; mood: string; instruments: string })[] = [
  { name: 'Exploration', prompt: 'Open-world exploration theme, slow tempo', genre: 'Orchestral', mood: 'Curious, calm', instruments: 'Strings, flute, harp', duration: 60 },
  { name: 'Combat', prompt: 'Driving battle music, 140 BPM', genre: 'Epic orchestral', mood: 'Tense, urgent', instruments: 'Taiko drums, low brass, staccato strings', duration: 45 },
  { name: 'Village', prompt: 'Peaceful medieval village tune, 90 BPM', genre: 'Folk', mood: 'Warm, cheerful', instruments: 'Lute, recorder, hand drum', duration: 60 },
  { name: 'Boss encounter', prompt: 'Boss fight theme, 150 BPM', genre: 'Dark orchestral', mood: 'Menacing, relentless', instruments: 'Choir, brass, heavy percussion', duration: 60 },
  { name: 'Main menu', prompt: 'Main menu theme, 70 BPM', genre: 'Ambient', mood: 'Mysterious, inviting', instruments: 'Piano, soft pads, cello', duration: 60 },
  { name: 'Stealth', prompt: 'Sneaking underscore, sparse, 80 BPM', genre: 'Minimal', mood: 'Suspenseful', instruments: 'Pizzicato strings, bass clarinet', duration: 45 },
  { name: 'Victory', prompt: 'Short victory fanfare', genre: 'Orchestral', mood: 'Triumphant', instruments: 'Trumpets, timpani, snare', duration: 10 },
]
export const AMBIENCE_PRESETS: Preset[] = [
  ['Medieval village', 'Medieval village square in daytime, distant voices, blacksmith hammering, chickens, cart wheels'],
  ['Forest, day', 'Forest in daytime, varied birdsong, light wind through leaves'],
  ['Forest, night', 'Forest at night, crickets, an owl hooting far away, soft wind'],
  ['Rain and thunderstorm', 'Steady heavy rain with distant rolling thunder'],
  ['Underground cave', 'Deep underground cave, echoing water drips, low air rumble'],
  ['River and waterfall', 'Flowing river with a waterfall nearby, natural field recording'],
  ['Tavern', 'Busy medieval tavern, murmuring crowd, clinking mugs, crackling fireplace'],
  ['Haunted ruins', 'Haunted ruins at night, moaning wind, creaking wood, eerie low drones'],
].map(([name, prompt]) => ({ name, prompt, duration: 30 }))
