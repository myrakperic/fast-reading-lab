"use strict";

const practiceTexts = [...foundationPractice, ...bridgePractice, ...stretchPractice];
const bankId = stage => "level-bank-"+stage;

function createPracticeBank(grade) {
  return practiceTexts.map((source, stageIndex) => source.trim().split(/\r?\n/).map((row, setIndex) => {
    const [
      title, genre, first, second, third, fourth,
      word, meaning, wrongWord1, wrongWord2, wrongWord3, wordClue,
      evidence1, evidence2, wrongEvidence1, wrongEvidence2, multiStem,
      readingAnswer, wrongReading1, wrongReading2, wrongReading3, readingStem,
      detailStem, detailAnswer, wrongDetail1, wrongDetail2, wrongDetail3, bestRef, evidenceReason
    ] = row.split("|").map(field => field.trim());
    const stage = stageIndex+1;
    const id = "level-set-"+stage+"-"+(setIndex+1);
    const paragraphs = [first, second, third, fourth];
    const blocks = paragraphs.map((text,index) => ({num:index+1,text}));
    if (genre === "Paired texts") {
      blocks.splice(2,0,{num:null,text:"Text B"});
      blocks.unshift({num:null,text:"Text A"});
    }
    const passage = {id,title,genre,stage,blocks,credit:"Original practice passage · Reading Lab",items:[]};
    const lead = genre === "Fiction" ? "Fiction" : genre === "Paired texts" ? "Paired texts" : "Informational text";
    const ref = Number(bestRef);
    const vocabulary = [
      practiceOption(meaning,true,2,wordClue),
      ...[wrongWord1,wrongWord2,wrongWord3].map(text => practiceOption(text,false,2,
        `Substituting “${text}” changes what the sentence is saying. ${wordClue}`))
    ];
    const multi = [
      ...[evidence1,evidence2].map(text => practiceOption(text,true,2,
        `Paragraph 2 supports this choice directly. Test it alongside the other supported detail, “${text === evidence1 ? evidence2 : evidence1}.”`)),
      ...[wrongEvidence1,wrongEvidence2].map(text => practiceOption(text,false,2,
        `The details that answer this question are “${evidence1}” and “${evidence2}.” This choice does not show the same thing in paragraph 2.`))
    ];
    const reading = [
      practiceOption(readingAnswer,true,ref,evidenceReason),
      ...[wrongReading1,wrongReading2,wrongReading3].map(text => practiceOption(text,false,ref,
        `This interpretation does not fit the key evidence. ${evidenceReason}`))
    ];
    const evidence = paragraphs.map((text,index) => practiceOption("Paragraph "+(index+1),index+1 === ref,index+1,
      index+1 === ref ? evidenceReason : `This paragraph begins “${firstSentence(text)}” Recheck paragraph ${ref} for the strongest support. ${evidenceReason}`));
    const detail = [
      practiceOption(detailAnswer,true,4,`Paragraph 4 supports this answer. Read it again and match the detail to “${detailAnswer}.”`),
      ...[wrongDetail1,wrongDetail2,wrongDetail3].map(text => practiceOption(text,false,4,
        `Check what paragraph 4 actually supports. It points to “${detailAnswer},” so this choice goes beyond or changes the information given.`))
    ];

    addPracticeItem(passage,grade,"vocabulary",`What does “${word}” mean as used in paragraph 2?`,vocabulary,wordClue,"Vocabulary in context");
    addPracticeItem(passage,grade,"multi-select",multiStem,multi,
      `Read paragraph 2 for both details. The supported choices are “${evidence1}” and “${evidence2}.”`,lead);
    const evidenceChoices = grade === 10 ? evidence : evidence.slice(0,3);
    addPracticeItem(passage,grade,"paired",readingStem,reading,evidenceReason,lead,evidenceChoices);
    addPracticeItem(passage,grade,"reading",detailStem,detail,
      `The answer is “${detailAnswer}.” Return to paragraph 4 and compare that detail with the wording of the question.`,lead);
    return passage;
  }));
}

function practiceOption(text, correct, ref, reason) {
  return {text,correct,refs:[ref],reason};
}

function firstSentence(text) {
  return text.match(/^[^.!?]+[.!?]/)?.[0] ?? text;
}

function addPracticeItem(passage, grade, kind, stem, choices, explanation, skill, evidenceChoices) {
  const id = passage.id+"-"+kind;
  const shuffle = (options,label) => stableOrder(options.length,grade+"-"+id+label).map(index => options[index]);
  const options = shuffle(choices,"A");
  const parts = evidenceChoices ? [
    {label:"Part A", stem, start:0, end:options.length},
    {label:"Part B", stem:"Which paragraph provides the strongest evidence for the correct answer to Part A?",
      start:options.length,end:options.length+evidenceChoices.length}
  ] : undefined;
  if (parts) options.push(...shuffle(evidenceChoices,"B"));
  const key = options.flatMap((option,index)=>option.correct ? [index] : []);
  const evidence = [...new Set(key.flatMap(index=>options[index].refs))];
  passage.items.push({id,passageId:passage.id,stage:passage.stage,kind,stem,options,key,evidence,parts,
    explanation,skill,detailed:true,benchmark:kind === "vocabulary" ? "V.1.3" : undefined,
    category:kind === "vocabulary" || passage.genre === "Paired texts" ? categories["3"]
      : passage.genre === "Fiction" ? categories["1"] : categories["2"]});
}
