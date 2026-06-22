import { expect, test } from 'bun:test';
import { extractMorphalou } from './extract-morphalou.js';

const fixture = `GRAPHIE;ID;CATÉGORIE;SOUS CATÉGORIE;LOCUTION;GENRE;AUTRES LEMMES LIÉS;PHONÉTIQUE;ORIGINES;GRAPHIE;ID;NOMBRE;MODE;GENRE;TEMPS;PERSONNE;PHONÉTIQUE;ORIGINES
manger;1;Verbe;;;-;;;morphalou;mangeons;2;plural;indicative;-;present;firstPerson;;morphalou
heureux;2;Adjectif qualificatif;;;masculine;;;morphalou;heureuses;3;plural;-;feminine;-;-;;morphalou
M;3;Nom commun;abréviation;;masculine;;;morphalou;M;4;singular;-;-;-;-;;morphalou
tjs;4;Adverbe;;;-;variante du lemme #1 "toujours";;morphalou;tjs;5;-;-;-;-;-;;morphalou
Paris;5;Nom commun;;;masculine;;;morphalou;Paris;6;singular;-;-;-;-;;morphalou
`;

test('keeps grammatical forms while rejecting abbreviations, variants, and capitalized forms', () => {
	const result = extractMorphalou(fixture, new Set(['heureuses']));

	expect(result.words).toEqual(['mangeons']);
  expect(result.rejected.abbreviation).toBe(1);
  expect(result.rejected.variant).toBe(1);
	expect(result.rejected.uppercase).toBe(1);
	expect(result.rejected.denylisted).toBe(1);
});
