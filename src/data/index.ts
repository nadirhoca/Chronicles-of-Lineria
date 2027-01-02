import cardsJson from './cards.json';
import skillsJson from './skills.json';
import type { CardDefinition, CardSkillSlot, SkillDefinition } from '../types/game';

export const CARDS: CardDefinition[] = cardsJson as unknown as CardDefinition[];
export const SKILLS: SkillDefinition[] = skillsJson as unknown as SkillDefinition[];

export const CARD_BY_ID: Record<string, CardDefinition> = Object.assign(
  Object.create(null) as Record<string, CardDefinition>,
  Object.fromEntries(CARDS.map((card) => [card.id, card]))
);

export const SKILL_BY_ID: Record<string, SkillDefinition> = Object.assign(
  Object.create(null) as Record<string, SkillDefinition>,
  Object.fromEntries(SKILLS.map((skill) => [skill.id, skill]))
);

export function getCard(id: string): CardDefinition {
  const card = Object.prototype.hasOwnProperty.call(CARD_BY_ID, id) ? CARD_BY_ID[id] : undefined;
  if (!card) {
    throw new Error(`Unknown card id: ${id}`);
  }
  return card;
}

export function getSkill(id: string): SkillDefinition {
  const skill = Object.prototype.hasOwnProperty.call(SKILL_BY_ID, id)
    ? SKILL_BY_ID[id]
    : undefined;
  if (!skill) {
    throw new Error(`Unknown skill id: ${id}`);
  }
  return skill;
}

export function cardImageUrl(id: string): string {
  return `${import.meta.env.BASE_URL}assets/cards/${id}.webp`;
}

export const CARD_BACK_URL = `${import.meta.env.BASE_URL}assets/cards/_back.webp?v=lineria`;
export const THIEF_IMAGE_URL = `${import.meta.env.BASE_URL}assets/thief.png`;

export function statsAtLevel(card: CardDefinition, level: number): { hp: number; atk: number } {
  const clamped = Math.max(0, Math.min(10, Math.floor(level)));
  return {
    hp: card.baseHp + card.hpPerLevel * clamped,
    atk: card.baseAtk + card.atkPerLevel * clamped,
  };
}

export function unlockedSkills(card: CardDefinition, level: number): CardSkillSlot[] {
  const clamped = Math.max(0, Math.min(10, Math.floor(level)));
  return card.skills.filter((slot) => clamped >= slot.unlockLevel);
}
