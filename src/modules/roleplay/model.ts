import type { JapaneseLevel, Lang } from "../../data";

export type RoleplayTone = "natural" | "awkward" | "wrong";

export type RoleplayLine = {
  text: string;
  reading?: string;
  furigana?: string;
  romaji?: string;
  translationTr: string;
};

export type RoleplayChoice = {
  id: string;
  text: string;
  reading?: string;
  furigana?: string;
  romaji?: string;
  translationTr: string;
  tone: RoleplayTone;
  registerTagTr: string;
  npcReaction: RoleplayLine;
  coachTr: string;
  nextTurnId: string | null;
};

export type RoleplayTurn = {
  id: string;
  npcLine: RoleplayLine;
  promptTr: string;
  choices: [RoleplayChoice, RoleplayChoice, RoleplayChoice];
};

export type RoleplayScenario = {
  id: string;
  lang: Lang;
  level: "A1" | "A2" | "B1" | "B2" | "C1" | JapaneseLevel;
  unitIndex: number;
  titleTr: string;
  subtitleTr: string;
  settingTr: string;
  npcName: string;
  npcRoleTr: string;
  npcAvatar: string;
  politenessNoteTr?: string;
  startTurnId: string;
  turns: RoleplayTurn[];
  closingLine: RoleplayLine;
};

export function roleplayStepId(
  s: Pick<RoleplayScenario, "lang" | "level" | "unitIndex">,
): string {
  return `${s.lang}/${s.level}/${s.unitIndex}/roleplay`;
}
