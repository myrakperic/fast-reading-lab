"use strict";

// [word, meaning, Spanish gloss, first context, second context, clue]
const questWords = {
  9: [
    ["jarred","shook suddenly","sacudió","The skateboard hit the curb and jarred her wrist.","A pothole jarred the loose mirror out of place.","something was shaken by a sudden impact"],
    ["disclosure","sharing information previously kept private","revelación","His disclosure that he wrote the song surprised the band.","The report's disclosure of hidden fees changed the board's vote.","information had been kept private"],
    ["vanquished","defeated completely","derrotó","The chess team vanquished its rivals, winning every match.","The last trapped dragon was vanquished when it surrendered.","the opponent lost completely"],
    ["elusive","hard to find or catch","escurridizo","The elusive fox vanished each time the camera turned on.","A solution remained elusive after four experiments.","something remained hard to find"],
    ["waned","gradually became weaker","disminuyó","As the storm waned, the wind slowed to a breeze.","Interest in the club waned until only two members attended.","something grew weaker over time"],
    ["formulaic","following a predictable pattern","predecible","The stories felt formulaic because each ended the same way.","The formulaic design used the same layout on every page.","the same pattern kept repeating"],
    ["mottled","marked with spots of different colors","moteado","The moth's mottled wings had patches of tan and gray.","Mottled stones with pale streaks lined the garden path.","the surface had patches or streaks of color"],
    ["brusquely","in a short, abrupt manner","bruscamente","The clerk answered brusquely, then turned away mid-sentence.","She ended the call brusquely with a sharp goodbye.","someone spoke or acted abruptly"],
    ["skeptically","with doubt","con escepticismo","He looked skeptically at the flyer promising free laptops.","She questioned the claim skeptically and requested proof.","someone doubted a claim"],
    ["mollified","made less angry","calmó","The apology mollified the frustrated fans.","The coach's explanation mollified parents who had been upset.","someone became less angry"],
    ["indignation","anger at something unfair","indignación","Students felt indignation when only one group was punished.","Her indignation grew when she saw the rules applied unevenly.","unfair treatment caused anger"],
    ["reprehensible","deserving strong criticism","censurable","The captain called cheating reprehensible and reported it.","The committee condemned the reprehensible treatment of the workers.","a serious wrong was condemned"]
  ],
  10: [
    ["antenatal","before birth","prenatal","Antenatal appointments took place months before the baby arrived.","The clinic offered antenatal care to patients who were expecting a baby.","the events took place before birth"],
    ["oblivion","the state of being forgotten","olvido","Without the archive, the once-famous story fell into oblivion.","A new recording rescued the song from oblivion after decades of silence.","something faded from memory"],
    ["lustre","a soft shine","brillo","Polishing restored the bronze lamp's lustre.","Even in the dark room, the pearl's lustre caught the eye.","a surface reflected light"],
    ["affront","a deliberate or serious insult","ofensa","She took the public accusation as an affront to her honesty.","Leaving the host's gift in the trash was an affront to the host.","an act showed disrespect"],
    ["sovereignty","the authority to govern independently","soberanía","The island defended its sovereignty by making its own laws.","The treaty recognized the region's sovereignty over its own decisions.","a community governs itself"],
    ["pessimistic","expecting an unfavorable outcome","pesimista","He was pessimistic about the rescue and expected it to fail.","The pessimistic forecast predicted losses even after a strong start.","someone expected a poor result"],
    ["mettle","courage in a difficult situation","entereza","The rescue tested her mettle as she climbed into the smoke.","The team showed its mettle by holding steady under pressure.","someone showed courage under pressure"],
    ["portentous","suggesting that something important or troubling is coming","ominoso","A portentous silence fell just before the verdict.","The film opened with a portentous rumble that hinted at disaster.","a sign hinted at something significant"],
    ["prodigious","remarkably great in size or amount","prodigioso","A prodigious pile of donations filled the gym overnight.","The researcher produced a prodigious volume of notes in one week.","the amount was unusually large"],
    ["anachronism","something placed in the wrong time period","anacronismo","A smartwatch in a medieval drama is an anachronism.","The neon sign was an anachronism in scenery set in ancient Rome.","an object does not belong to the era"],
    ["servile","too eager to obey or please someone powerful","servil","His servile praise continued even when the boss was plainly wrong.","The aide's servile nods suggested he would agree with anything.","someone showed excessive obedience"],
    ["discourse","extended discussion or exchange of ideas","discurso","The debate raised the level of public discourse on housing.","Students joined a thoughtful discourse about the new policy.","people exchanged ideas on a topic"]
  ]
};

const questRoots = {
  disclosure:["disclose","reveal or make known"],
  reprehensible:["-ible","able to be"],
  antenatal:["ante-","before"],
  sovereignty:["sovereign","having independent authority"],
  portentous:["portent","a sign of something to come"],
  anachronism:["chron","time"]
};
