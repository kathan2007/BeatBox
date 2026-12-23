import { describe, expect, it } from 'vitest';
import {
  cleanTrackTitle,
  detectEnergy,
  detectLanguage,
  detectMoodTags,
  parseArtistAndTitle,
  parseIsoDuration,
} from '../services/metadata-tagger.js';

const REAL_STYLE_CASES: Array<{
  title: string;
  channel: string;
  expectedMood: string;
  expectedLang: string;
}> = [
  { title: 'Apna Bana Le (From "Bhediya") | Arijit Singh', channel: 'Zee Music Company', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Kesariya (Official Video) | Brahmastra | Arijit Singh', channel: 'Sony Music India', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Tum Hi Ho Aashiqui 2 Full Song | Arijit Singh', channel: 'T-Series', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Raataan Lambiyan (Official Video) | Jubin Nautiyal', channel: 'Sony Music India', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Samjhawan Lyrical Video | Arijit Singh', channel: 'Sony Music India', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Gerua (Official Video) | Shah Rukh Khan | Arijit Singh', channel: 'Sony Music India', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Zaalima | Raees | Arijit Singh', channel: 'Zee Music Company', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Shayad (From "Love Aaj Kal") | Pritam', channel: 'Sony Music India', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Humsafar (Full Video) | Badrinath Ki Dulhania', channel: 'T-Series', expectedMood: 'romantic', expectedLang: 'hi' },
  { title: 'Ed Sheeran - Perfect (Official Music Video)', channel: 'Ed Sheeran', expectedMood: 'romantic', expectedLang: 'en' },
  { title: 'Kar Har Maidaan Fateh | Sanju | Sukhwinder Singh', channel: 'T-Series', expectedMood: 'workout', expectedLang: 'hi' },
  { title: 'Zinda (Official Video) | Bhaag Milkha Bhaag', channel: 'Sony Music India', expectedMood: 'workout', expectedLang: 'hi' },
  { title: 'Dangal Title Track | Daler Mehndi', channel: 'Zee Music Company', expectedMood: 'workout', expectedLang: 'hi' },
  { title: 'Brothers Anthem Full Video | Vishal Dadlani', channel: 'Sony Music India', expectedMood: 'workout', expectedLang: 'hi' },
  { title: 'Sultan Title Track | Sukhwinder Singh', channel: 'YRF', expectedMood: 'workout', expectedLang: 'hi' },
  { title: 'Chak De India (Full Song)', channel: 'YRF', expectedMood: 'workout', expectedLang: 'hi' },
  { title: 'Eminem - Till I Collapse (Gym Workout Mix)', channel: 'Workout Hub', expectedMood: 'workout', expectedLang: 'en' },
  { title: 'Imagine Dragons - Believer (Workout Audio)', channel: 'ImagineDragonsVEVO', expectedMood: 'workout', expectedLang: 'en' },
  { title: 'Sidhu Moose Wala - 295 (Gym Beast Phonk)', channel: 'Sidhu Moose Wala', expectedMood: 'workout', expectedLang: 'pa' },
  { title: 'Sia - Unstoppable (Fitness Motivation)', channel: 'SiaVEVO', expectedMood: 'workout', expectedLang: 'en' },
  { title: 'Channa Mereya (Full Video) | Ae Dil Hai Mushkil', channel: 'Sony Music India', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'Agar Tum Saath Ho (Tamasha) | Arijit Singh', channel: 'T-Series', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'Bekhayali Full Song | Kabir Singh | Sachet Tandon', channel: 'T-Series', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'Hamdard (Full Video) | Ek Villain', channel: 'T-Series', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'Phir Bhi Tumko Chaahunga | Arijit Singh', channel: 'Zee Music Company', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'Tadap Tadap Ke | Hum Dil De Chuke Sanam', channel: 'T-Series', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'B Praak - Mann Bharryaa 2.0 (Sad Song)', channel: 'DM - Desi Melodies', expectedMood: 'sad', expectedLang: 'pa' },
  { title: 'Adele - Someone Like You (Official Video)', channel: 'AdeleVEVO', expectedMood: 'sad', expectedLang: 'en' },
  { title: 'Bewafa Tera Masoom Chehra | Jubin Nautiyal', channel: 'T-Series', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'Judaai (Badlapur) | Arijit Singh', channel: 'Zee Music Company', expectedMood: 'sad', expectedLang: 'hi' },
  { title: 'Kala Chashma | Baar Baar Dekho | Badshah', channel: 'Zee Music Company', expectedMood: 'party', expectedLang: 'hi' },
  { title: 'Kar Gayi Chull | Kapoor & Sons | Badshah', channel: 'Sony Music India', expectedMood: 'party', expectedLang: 'hi' },
  { title: 'Badtameez Dil Full Song | Yeh Jawaani Hai Deewani', channel: 'T-Series', expectedMood: 'party', expectedLang: 'hi' },
  { title: 'Garmi Song | Street Dancer 3D | Badshah', channel: 'T-Series', expectedMood: 'party', expectedLang: 'hi' },
  { title: 'Diljit Dosanjh - Born To Shine (Party Bhangra)', channel: 'Diljit Dosanjh', expectedMood: 'party', expectedLang: 'pa' },
  { title: 'Yo Yo Honey Singh - Blue Eyes (DJ Remix)', channel: 'T-Series', expectedMood: 'party', expectedLang: 'hi' },
  { title: 'Gallan Goodiyaan | Dil Dhadakne Do', channel: 'T-Series', expectedMood: 'party', expectedLang: 'hi' },
  { title: 'Tauba Tauba | Bad Newz | Karan Aujla', channel: 'Saregama Music', expectedMood: 'party', expectedLang: 'pa' },
  { title: 'Ilahi (Slowed + Reverb) | Hindi Lofi Chill', channel: 'Lofi Bollywood', expectedMood: 'chill', expectedLang: 'hi' },
  { title: 'Kabira (Unplugged Acoustic) | Pritam', channel: 'T-Series', expectedMood: 'chill', expectedLang: 'hi' },
  { title: 'Kun Faya Kun (Rockstar) | A.R. Rahman', channel: 'T-Series', expectedMood: 'chill', expectedLang: 'hi' },
  { title: 'AP Dhillon - Excuses (Lofi Chill)', channel: 'AP Dhillon', expectedMood: 'chill', expectedLang: 'pa' },
];

describe('Metadata Tagger (42 real-style titles)', () => {
  it.each(REAL_STYLE_CASES)(
    'correctly classifies mood and language for "$title"',
    ({ title, channel, expectedMood, expectedLang }) => {
      const moods = detectMoodTags({ title, channelTitle: channel });
      const lang = detectLanguage({ title, channelTitle: channel });
      expect(moods).toContain(expectedMood);
      expect(lang).toBe(expectedLang);
    }
  );

  it('strips noise tokens and parses artist/title cleanly', () => {
    expect(cleanTrackTitle('Kesariya (Official Video) [4K]')).toBe('Kesariya');
    expect(parseArtistAndTitle('Ed Sheeran - Perfect (Official Music Video)', 'Ed Sheeran')).toEqual({
      artist: 'Ed Sheeran',
      cleanTitle: 'Perfect',
    });
    expect(parseArtistAndTitle('Apna Bana Le | Arijit Singh', 'Zee Music')).toEqual({
      cleanTitle: 'Apna Bana Le',
      artist: 'Arijit Singh',
    });
  });

  it('parses ISO-8601 durations and detects energy levels', () => {
    expect(parseIsoDuration('PT3M45S')).toBe(225);
    expect(parseIsoDuration('PT1H2M10S')).toBe(3730);
    expect(
      detectEnergy({
        title: 'Party DJ Remix Bass',
        moodTags: ['party'],
        durationSec: 210,
      })
    ).toBe('high');
    expect(
      detectEnergy({
        title: 'Hindi Lofi Slowed Reverb',
        moodTags: ['chill'],
        durationSec: 220,
      })
    ).toBe('low');
  });
});
