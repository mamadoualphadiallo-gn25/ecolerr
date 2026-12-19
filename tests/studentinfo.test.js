'use strict';
const test = require('node:test');
const assert = require('node:assert');
const Info = require('../src/core/studentinfo');

test('titres de colonnes reconnus (synonymes, accents, majuscules)', () => {
  const f = Info.fieldForHeader;
  assert.strictEqual(f('Matricule'), 'matricule');
  assert.strictEqual(f('NOM'), 'nom');
  assert.strictEqual(f('Prénom'), 'prenom');
  assert.strictEqual(f('Sexe (M/F)'), 'sexe');
  assert.strictEqual(f('Genre'), 'sexe');
  assert.strictEqual(f('Date de naissance'), 'naissance');
  assert.strictEqual(f('Né(e) le'), 'naissance');
  assert.strictEqual(f('Lieu de naissance'), 'lieu');
  assert.strictEqual(f('Parent / Tuteur'), 'parent');
  assert.strictEqual(f('Père'), 'parent');
  assert.strictEqual(f('Téléphone du parent'), 'tel');
  assert.strictEqual(f('Contact'), 'tel');
  assert.strictEqual(f('Observations'), 'obs');
  assert.strictEqual(f('Nom complet (technique)'), null);
  assert.strictEqual(f('N°'), null);
  assert.strictEqual(f(''), null);
});

test("l'en-tête de l'ancien classeur est entièrement reconnu", () => {
  const cols = Info.mapHeaders(['N°', 'Matricule', 'Nom', 'Prénom', 'Sexe (M/F)', 'Date de naissance', 'Lieu de naissance', 'Parent / Tuteur', 'Téléphone du parent', 'Observations', 'Nom complet (technique)']);
  assert.deepStrictEqual(cols, { matricule: 2, nom: 3, prenom: 4, sexe: 5, naissance: 6, lieu: 7, parent: 8, tel: 9, obs: 10 });
});

test('dates de naissance', () => {
  const d = Info.parseBirthDate;
  assert.strictEqual(d('12/03/2013'), '2013-03-12');
  assert.strictEqual(d('1/3/2013'), '2013-03-01');
  assert.strictEqual(d('12-03-13'), '2013-03-12');
  assert.strictEqual(d('12.03.2013'), '2013-03-12');
  assert.strictEqual(d('2013-03-12'), '2013-03-12');
  assert.strictEqual(d(new Date(Date.UTC(2013, 2, 12))), '2013-03-12');
  assert.strictEqual(d(41345), '2013-03-12'); // numéro de série Excel
  assert.strictEqual(d('31/02/2013'), '31/02/2013'); // date impossible : gardée telle quelle
  assert.strictEqual(d('vers 2013'), 'vers 2013');
  assert.strictEqual(d(''), '');
  assert.strictEqual(d(null), '');
});

test('aller-retour date ISO ↔ date Excel', () => {
  assert.strictEqual(Info.parseBirthDate(Info.isoToDate('2013-03-12')), '2013-03-12');
  assert.strictEqual(Info.isoToDate('pas une date'), null);
  assert.strictEqual(Info.isoToDate('2013-02-31'), null);
});
