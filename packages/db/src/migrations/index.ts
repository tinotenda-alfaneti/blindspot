import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_init.js';
import * as m0002 from './0002_games.js';
import * as m0003 from './0003_analyses.js';
import * as m0004 from './0004_mistakes.js';
import * as m0005 from './0005_exercises.js';
import * as m0006 from './0006_attempts.js';
import * as m0007 from './0007_cctv.js';
import * as m0008 from './0008_repertoire.js';
import * as m0009 from './0009_academy.js';
import * as m0010 from './0010_resources.js';
import * as m0011 from './0011_classifier_version.js';
import * as m0012 from './0012_drop_academy.js';
import * as m0013 from './0013_cctv_letters.js';
import * as m0014 from './0014_coach.js';
import * as m0015 from './0015_drop_unused.js';
import * as m0016 from './0016_daily_reviews.js';
import * as m0017 from './0017_threat_exercises.js';
import * as m0018 from './0018_game_notes.js';

// Static list, so migrations bundle cleanly. Add new migrations here in order.
export const migrations: Record<string, Migration> = {
  '0001_init': m0001,
  '0002_games': m0002,
  '0003_analyses': m0003,
  '0004_mistakes': m0004,
  '0005_exercises': m0005,
  '0006_attempts': m0006,
  '0007_cctv': m0007,
  '0008_repertoire': m0008,
  '0009_academy': m0009,
  '0010_resources': m0010,
  '0011_classifier_version': m0011,
  '0012_drop_academy': m0012,
  '0013_cctv_letters': m0013,
  '0014_coach': m0014,
  '0015_drop_unused': m0015,
  '0016_daily_reviews': m0016,
  '0017_threat_exercises': m0017,
  '0018_game_notes': m0018,
};
