import type { Rng } from '../core/rng';

/**
 * Everything the soldiers say. Pure data: the game speaks each sentence with a recorded clip of the same words
 * (`tools/voices/`), so run `npm run voices` after changing anything here.
 * {name} a soldier, {door} a door, {cam} a camera, {way} a direction, {far} a distance.
 */
export const lines = {
  // Not sure yet
  curious: ['What is that?', 'Is somebody there?', 'Did something move?', 'Hm. What was that?'],
  settled: ['It is nothing.', 'My eyes are tired.', 'Nothing. Just shadows.', 'I am seeing things.'],
  seen: ['Someone there?', 'Hey. Who is that?', 'I saw something move.', 'You there. Stop.'],
  heard: ['What was that?', 'Did you hear that?', 'Hello?', 'I heard something.', 'That came from over there.'],
  buzz: ['Something is buzzing up there.', 'Do you hear that? Like a wasp.', 'One of our drones?'],
  look: ['I will take a look.', 'It came from here.', 'Show yourself.', 'Let me see.', 'Who is there?'],
  nothing: ['Nothing here.', 'Nothing.', 'Must be the wind.', 'Nobody here. False alarm.', 'An animal, maybe.', 'I hate this place.', 'There is nothing here. Back to my post.'],
  // What he finds
  door: ['Who left {door} open?', 'Why is {door} open?'],
  wire: ['The wire is cut!', 'Somebody cut the wire!'],
  lamp: ['Lamp is out. It was working a minute ago.', 'Who put that lamp out?'],
  tracks: ['Footprints. Not ours.', 'Fresh tracks here.', 'Somebody walked here. Not long ago.'],
  body: ['Man down! It is {name}!', "{name}! He's dead!"],
  bound: ['I have you. Take your rifle.', 'Hold still. I will cut you loose.'],
  // Looking for him
  search: ['Check the corners.', 'He cannot be far.', 'Nothing on this side.', 'Clear here. Keep looking.', 'He is close. I know it.', 'Come out. Hands where I can see them.', 'Watch the trees.', 'Spread out. Look behind everything.'],
  over: ['Nothing here. Stay sharp.', 'He is gone. Keep your eyes open.', 'No sign of him. Back to your posts.', 'We lost him.'],
  empty: ['He was right here.', 'Gone. Search the area.', 'He cannot have gone far.'],
  // Fighting
  shot: ['Shot fired! Eyes open!', 'That was a rifle!', 'Shot! Spread out!'],
  bang: ['Explosion! Get down!', 'That was a grenade!', 'What just went off?'],
  contact: ['Contact!', 'There he is!', 'Enemy! Over there!', 'I see him!'],
  lost: ['Lost him!', 'Where did he go?', 'He moved!', 'I cannot see him!'],
  pinned: ['Taking fire!', 'Get down!', 'Rounds coming in! Stay low!'],
  flank: ['Moving! Cover me!', 'Going around!'],
  hurt: ['I am hit! Falling back!', 'I am hit!'],
  struck: ['I am hit!', 'He got me!'],
  reload: ['Reloading!', 'Changing magazine!'],
  frag: ['Grenade!', 'Grenade! Run!', 'Get away from it!'],
  smoke: ['Smoke! Watch the edges!', 'Smoke! I cannot see him!'],
  blind: ['My eyes!', 'I cannot see!', 'I am blind!'],
  alarm: ['Going for the alarm!', 'I will sound the alarm!'],
  dead: ['The alarm is dead!'],
  yield: ['Do not shoot! I am done!', 'Please. I have a family.', 'Enough! I give up!'],
  down: ['He is down. It is over.', 'He is down. Hold your fire.'],
  halt: ['Hey! Who are you?'],
  // Nobody to talk to
  idle: ['All quiet.', 'Nothing out here.', 'Nothing moving. Good.', 'My feet hurt.', 'Two more hours.', 'Same path, same trees.', 'Nobody comes up here.', 'What are we guarding, anyway?'],
  wary: ['Stay awake.', 'I do not like this.', 'Keep your eyes open.', 'Something is wrong here.'],
  // Over the radio
  callContact: ['Contact, contact! {way} of me. {far}!'],
  callBody: ['We have a man down. Repeat, man down!'],
  callBound: ['He is here somewhere. He tied up one of ours.'],
  callShots: ['Shots near my post. Checking.'],
  callTracks: ['Tracks near my position. Looking for him.'],
  callMissing: ['He is not answering.'],
  callClear: ['All quiet.'],
  callWire: ['The wire has been cut here. Somebody is inside.'],
  callPower: ['Power is out.'],
  callCamera: ['Movement on camera. {cam}.'],
  again: ['{name}. Say again? You broke up.'],
  roll: ['Roll call. Sound off.'],
  present: ['Here. All quiet.', 'Here. Nothing moving.', 'Present.', 'Still awake.'],
  answer: ['{names} Answer.'],
  coming: ['On my way.', 'Understood. Moving.'],
  check: ['I will check on him.'],
  mended: ['That did it. Power is back.'],
  camera: ['{cam} has gone dark. Somebody look.'],
  lights: ['Lights are out. Somebody see to the generator.'],
  fuse: ['The comms block is dark. Check the fuse box.'],
  console: ['Who is using the server room? Go and look.'],
} as const satisfies Record<string, readonly string[]>;
export type Cue = keyof typeof lines;

/** Said at the top of the voice. Recorded that way too. */
export const shouted: readonly Cue[] = ['wire', 'body', 'shot', 'bang', 'contact', 'lost', 'pinned', 'flank', 'hurt', 'struck', 'reload', 'frag', 'smoke', 'blind', 'alarm', 'dead', 'yield', 'halt', 'callContact'];
export const ways = ['North', 'North-west', 'West', 'South-west', 'South', 'South-east', 'East', 'North-east'];
const tens = ['', '', '', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
export const howFar = (d: number): string => (d < 12 ? 'Very close' : d < 32 ? 'Close' : d < 95 ? `About ${tens[Math.min(9, Math.round(d / 10))]} metres` : d < 150 ? 'About a hundred metres' : 'A long way off');
export const theDoor = (name?: string): string => (name ? `the ${name.charAt(0).toLowerCase()}${name.slice(1)}` : 'this door');

export interface Words { name?: string; names?: string; door?: string; cam?: string; way?: string; far?: string }
export const fill = (line: string, w: Words): string => line.replace(/\{(\w+)\}/g, (_, k: string) => w[k as keyof Words] ?? '');
/** One recorded clip each. */
export const sentences = (text: string): string[] => (text.match(/[^.!?]+[.!?]*/g) ?? []).map((s) => s.trim()).filter(Boolean);

/** Chooses what to say and never the same words twice in a row. Has its own dice, so talk never changes what men do. */
export class Tongue {
  private last = new Map<Cue, number>();
  private rng: Rng;
  constructor(rng: Rng) { this.rng = rng; } // written out, so that Node can read this file as it is
  pick(cue: Cue, w: Words = {}): string {
    const l: readonly string[] = lines[cue]; let i = Math.floor(this.rng.next() * l.length);
    if (l.length > 1 && i === this.last.get(cue)) i = (i + 1) % l.length;
    this.last.set(cue, i); return fill(l[i]!, w);
  }
  chance(p: number): boolean { return this.rng.next() < p; }
  range(a: number, b: number): number { return this.rng.range(a, b); }
}

interface Speakers { guards?: { name: string }[]; doors?: { name?: string }[]; chatter?: string[][]; mission?: { cameras?: { name: string }[]; truck?: { stops: { say?: string }[] } } }
/** Every sentence a mission can need, and whether it is shouted. */
export function script(levels: readonly Speakers[]): Map<string, boolean> {
  const out = new Map<string, boolean>(), add = (t: string, loud: boolean): void => { for (const s of sentences(t)) out.set(s, (out.get(s) ?? false) || loud); };
  const names = new Set<string>(), doors = new Set([theDoor()]), cams = new Set<string>();
  for (const l of levels) {
    for (const g of l.guards ?? []) names.add(g.name); for (const d of l.doors ?? []) if (d.name) doors.add(theDoor(d.name)); for (const c of l.mission?.cameras ?? []) cams.add(c.name);
    for (const c of l.chatter ?? []) for (const s of c) add(s, false); for (const s of l.mission?.truck?.stops ?? []) if (s.say) add(s.say, false);
  }
  const fars = [5, 20, 35, 45, 55, 65, 75, 85, 90, 120, 200].map(howFar);
  for (const cue of Object.keys(lines) as Cue[]) for (const line of lines[cue] as readonly string[]) {
    const loud = shouted.includes(cue), sets: Words[] = line.includes('{names}') || line.includes('{name}') ? [...names].map((name) => ({ name, names: `${name}.` })) : line.includes('{door}') ? [...doors].map((door) => ({ door })) : line.includes('{cam}') ? [...cams].map((cam) => ({ cam })) : line.includes('{way}') ? [...ways.map((way) => ({ way, far: fars[0]! })), ...fars.map((far) => ({ way: ways[0]!, far }))] : [{}];
    for (const w of sets) add(fill(line, w), loud);
  }
  return out;
}
