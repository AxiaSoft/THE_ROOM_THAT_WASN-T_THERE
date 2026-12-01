/**
 * Narrative content: items, documents, chapters, puzzle answers, endings.
 * Text-only so it can be edited without touching systems code.
 */

export const CABINET_CODE = '472';
export const KNOCK_SEQUENCE = [4, 11, 14, 18];

export const CHAPTERS = [
  { id: 1, num: 'CHAPTER I', name: 'THE ARRIVAL', objective: 'Enter the building. Find your grandmother\u2019s apartment.' },
  { id: 2, num: 'CHAPTER II', name: 'APARTMENT 19', objective: 'Search apartment 12 for anything about apartment 19.' },
  { id: 3, num: 'CHAPTER III', name: 'THE NEIGHBOR', objective: 'Go down to the basement. Find the tape player.' },
  { id: 4, num: 'CHAPTER IV', name: 'THE FOURTH FLOOR', objective: 'Knock on the doors in the order the tape described.' },
  { id: 5, num: 'CHAPTER V', name: 'BEHIND THE WALL', objective: 'Search apartment 19. One wall is not a wall.' },
  { id: 6, num: 'CHAPTER VI', name: 'THE TRUTH', objective: 'Remember what happened in the room.' }
];

/* ------------------------------ ITEMS ------------------------------ */
export const ITEMS = {
  key12: {
    id: 'key12', name: 'Apartment 12 Key', type: 'Key', icon: 'key',
    desc: 'A small brass key on a plastic tag. Someone wrote 12 on the tag in blue biro, then wrote it again, harder.',
    inspect: [
      'The tag is worn soft at the edges.',
      'On the back, in your grandmother\u2019s handwriting: "if you forget, it still opens."'
    ]
  },
  key19: {
    id: 'key19', name: 'Apartment 19 Key', type: 'Key', icon: 'keyold',
    desc: 'A heavy black iron key, too large for a modern lock. The bow is scratched with three lines \u2014 four, then one, then nine.',
    inspect: [
      'The key is warm. It has been warm since you picked it up.',
      'The bit is cut in a shape you have never seen on a door.'
    ]
  },
  photoA: {
    id: 'photoA', name: 'Photograph \u2014 Summer', type: 'Photograph', icon: 'photo',
    desc: 'A faded colour photograph. A woman stands in a doorway with one hand on the frame. Behind her the hallway is dark.',
    inspect: [
      'On the back, in pencil: "the summer we counted the rooms \u2014 4"',
      'The woman is your grandmother. She is looking at someone just outside the frame.'
    ]
  },
  photoB: {
    id: 'photoB', name: 'Photograph \u2014 Birthday', type: 'Photograph', icon: 'photo',
    desc: 'A table with candles. Two chairs. One of them is pushed back, as if someone has just stood up.',
    inspect: [
      'On the back: "his birthday. 7 candles. he wanted 7."',
      'There are two plates on the table, and only one slice of cake has been cut.'
    ]
  },
  photoC: {
    id: 'photoC', name: 'Photograph \u2014 Corridor', type: 'Photograph', icon: 'photo',
    desc: 'The corridor of this building, photographed from the stairwell. At the far end, a small figure stands facing the camera.',
    inspect: [
      'On the back: "the boy at the end of 2"',
      'You count the doors in the photograph. There is one more door than there should be.'
    ]
  },
  letter: {
    id: 'letter', name: 'Letter from Grandmother', type: 'Document', icon: 'letter',
    desc: 'A letter in a shaking hand, folded three times.',
    doc: 'letter'
  },
  noteNeighbor: {
    id: 'noteNeighbor', name: 'Note Under the Door', type: 'Document', icon: 'letter',
    desc: 'A page torn from a notebook, written in pencil, pushed under the door of apartment 12.',
    doc: 'noteNeighbor'
  },
  noteCabinet: {
    id: 'noteCabinet', name: 'Cabinet Note', type: 'Document', icon: 'letter',
    desc: 'A single index card, grey with damp.',
    doc: 'noteCabinet'
  },
  cassette: {
    id: 'cassette', name: 'Cassette Tape', type: 'Cassette', icon: 'cassette',
    desc: 'A cassette with a hand-written label: "FOR THE BOY \u2014 side A". The tape has been played so often the ribbon has thinned.',
    inspect: [
      'The spools are uneven. Someone stopped this tape in the middle, many times.',
      'You need a player.'
    ]
  },
  crowbar: {
    id: 'crowbar', name: 'Crowbar', type: 'Tool', icon: 'crowbar',
    desc: 'Red paint, flaking. Heavy enough to make you believe in walls.',
    inspect: ['On the shaft, a strip of tape with a name written on it. The ink has run. It might be yours.']
  },
  fuse: {
    id: 'fuse', name: 'Ceramic Fuse', type: 'Object', icon: 'fuse',
    desc: 'A fat ceramic fuse with a brass cap. The filament inside is whole.',
    inspect: ['30A. Old. Somebody took this out of the box deliberately, and put it in a drawer upstairs.']
  },
  locket: {
    id: 'locket', name: 'Locket', type: 'Object', icon: 'locket',
    desc: 'A small silver locket, tarnished black. Inside: two locks of hair, one dark, one lighter.',
    memory: true,
    inspect: ['Two children. Not one.', 'You do not remember a brother. Your mouth knows the shape of the word anyway.']
  },
  drawing: {
    id: 'drawing', name: 'Crayon Drawing', type: 'Object', icon: 'drawing',
    memory: true,
    desc: 'A child\u2019s drawing of a house: a corridor, a lamp, and a door with a number on it. The number is 19.',
    inspect: ['Three figures are drawn in the doorway. The third one is scribbled out so hard the paper has torn.']
  },
  card: {
    id: 'card', name: 'Birthday Card', type: 'Object', icon: 'card',
    memory: true,
    desc: 'A card, never given. "Happy 7th birthday, Nima \u2014 from your brother."',
    inspect: ['The handwriting is a child\u2019s. Then, in an adult hand, lower down: "I am sorry I forgot you."']
  }
};

/* --------------------------- DOCUMENTS --------------------------- */
export const DOCS = {
  letter: {
    head: 'Letter \u2014 found in apartment 12',
    body: `Saman,

If you are reading this in the flat, then I am gone, and you have done the thing I asked you not to do, which is to come back.

The building has eighteen apartments. The papers say eighteen. The mailboxes say eighteen. Do not argue with the papers. They are the only thing in this building that has never lied.

I have left you the flat and everything in it, including the things I could not throw away. The photographs are in the drawer with the sewing things. Look at the backs of them. I wrote the numbers there when my hands were still steady, because I knew that one day I would stop being able to say them out loud.

There is a tape. Do not play it in the flat. Play it downstairs, where the walls are concrete and cannot remember anything.

And Saman \u2014 when you count the doors, count them out loud.

Your grandmother,
M.`,
  },
  noteNeighbor: {
    head: 'Note \u2014 slid under the door',
    body: `You are the grandson.

I heard you come in. I am in 14. I would have knocked but I have learned not to stand in this corridor after dark, and I think you understand why, because you have been standing in it for an hour now without going anywhere.

Three things.

One. Your grandmother kept a tape player in the basement, on the bench by the boiler, because she said the flat "repeats things back". The tape is in the flat. You will find it.

Two. The fuse for the basement lights is missing. She kept it in the kitchen drawer, wrapped in a handkerchief, like it was a tooth. Put it back and the lights come on. You will want the lights on.

Three. If you hear knocking tonight \u2014 and you will \u2014 do not answer it by opening the door. Answer it by knocking back. In the right order. The tape will tell you the order.

Don't be clever about it. Just count.

\u2014 The one in 14`,
  },
  noteCabinet: {
    head: 'Index card \u2014 inside the cabinet',
    body: `If the key is here then I have already failed.

Nineteen is not a flat. It is the room we put him in when the doctor said it would be kinder to keep him quiet, and then it was the room we stopped going into, and then it was the room we stopped saying.

I keep the key in case he wants to come out.

He does not want to come out. He wants to be remembered. That is all he has ever wanted, and it is the one thing I could not give him, because to remember him I would have to say what we did.

Take the key. Do not take the room.`,
  },
  cassetteTranscript: {
    head: 'Tape \u2014 "FOR THE BOY \u2014 side A"',
    body: `[tape hiss]
[six seconds of a room: a clock, a chair leg, breathing]
[tone]

"...she counts them every night, so I count them with her."

"Four. Then eleven."

"You have to do it in the order she did it, or the building gets confused and puts the room back where it wasn\u2019t."

[static]
"...fourteen. Then eighteen."

[breathing]
"After eighteen there is one more and she never says it. That is the whole trick of this place. It is not a nineteenth room. It is a nineteenth number, and if you say it out loud it has to exist."

[the sound of a door, very close, being knocked on from the inside]

[faint, a child\u2019s voice, not on the tape]
"...say my name."`,
  },
  photoBacks: {
    head: 'Photographs \u2014 the backs',
    body: `You turn the photographs over one at a time and lay them on the table.

    "the summer we counted the rooms \u2014 4"

    "his birthday. 7 candles. he wanted 7."

    "the boy at the end of 2"

Three numbers. 4, 7, 2.

There was a lock on the cabinet in the bedroom. Three little brass dials.`,
  },
  guestLetter: {
    head: 'A letter, in a child\u2019s hand',
    body: `Dear Saman,

They said you were too small to remember me so they did not tell you.

That is alright. I have been very patient in here. I have counted the doors and I have counted the days and I have practised your name so I would say it right.

You are not supposed to be in this room. Nobody is.

But since you are here, sit down. There is a chair. There has always been a chair.

\u2014 N.`,
  }
};

/* ---------------------------- ENDINGS ---------------------------- */
export const ENDINGS = {
  remember: {
    kicker: 'ENDING I',
    title: 'HE IS REMEMBERED',
    text: `You say his name.

It is a small sound. It does what no lock, no key and no wall in this building could do, which is nothing at all to the room and everything to the boy standing in it.

The chair is empty. The lamp is warm. Somewhere above you, in a corridor you have not walked yet, a door closes gently, the way a door closes when someone has decided not to come in after all.

In the morning the building has eighteen apartments. The papers say eighteen. The mailboxes say eighteen.

You keep the key anyway. In your pocket, warm, for the rest of your life.`
  },
  stay: {
    kicker: 'ENDING II',
    title: 'THE GUEST',
    text: `You take his hand.

It is not cold. That is the thing nobody tells you. It is exactly as cold as your own hand, and it fits, because it is the same hand, on a different boy, in a different year.

You sit down in the chair. The room is very quiet. It is good to finally be somewhere you are expected.

In the morning the woman from apartment 14 knocks on the door of 19 and gets no answer, and will get no answer, and will stop knocking by the end of the week.

There is a new guest in the corridor now. He is patient. He has your face, and he is waiting for the next one who counts the doors.`
  },
  forget: {
    kicker: 'ENDING III',
    title: 'THE ROOM THAT WASN\u2019T THERE',
    text: `You leave.

You do not say his name. You are careful not to think it, the way you are careful with a bad tooth, and the building lets you go because a thing that is forgotten does not need to be locked up.

You sell the flat in spring. You never go back. You are fine, mostly, and when people ask about your childhood you tell them you were an only child, and you believe it, and that is the end of it.

Except some nights, in whatever flat you are living in, you get up for water and find yourself counting the doors on the way back to bed.

Four. Eleven. Fourteen. Eighteen.

You always stop there. You have learned to stop there.

You never say the last one.`
  }
};

export const MEMORY_ORDER = ['locket', 'drawing', 'card'];
