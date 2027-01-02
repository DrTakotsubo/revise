# Revise

A free flashcard app for your phone or laptop. It works without internet and has no account needed, no ads and no tracking.

**Open it: https://drtakotsubo.github.io/revise/**

The app is empty. You load your own card files into it, and they stay on your device.

## Install

- **Android app:** download `Revise.apk` from the [latest release](https://github.com/DrTakotsubo/revise/releases/latest) and tap it. Android asks once whether your browser may install apps. It adds six home screen widgets, a choice of app icons and the link to Anki on a laptop. It finds new versions here by itself and installs them after you allow it once (Settings > App updates). Your cards and progress stay.
- **Android without the app file:** open the link in Chrome, tap ⋮, then **Add to Home screen**.
- **iPhone:** open the link in Safari, tap Share, then **Add to Home Screen**. Do this before you load cards, and always open the app from the home screen.
- **Laptop:** just open the link.

Then tap **Load card files**. You can choose several at once.

## How to use it

1. **Solve section questions.** Open Subjects, choose a chapter, and try to answer before you tap **Show answer**. Each question comes once.
2. **Tap what you missed.** Under every answer are its single facts. The ones you tap are marked in yellow and join your daily reviews. The ones you knew stay away.
3. **Do your daily reviews.** Cards come back just before you would forget them.

   | Button | Press it when |
   |---|---|
   | Again | you did not know it |
   | Hard | you knew it, but struggled |
   | Good | you knew it (the normal choice) |
   | Easy | you knew it at once |

   You get at most 25 new facts a day.
4. **Picture quiz and lookalikes** are at the bottom of a subject. **Did not know** sends a card to your daily reviews.

**A good day:** reviews first, then read a chapter, then solve its questions the same day.

The same guide is in the app under **How it works**.

## Settings and Anki-style features

- **Settings:** cards a day, order, learning steps, FSRS (wanted memory, longest wait, your own parameters), difficult cards, two-button mode, swipes, timer, text size, light or dark.
- **⋯ on a card:** flag, hide until tomorrow, suspend, choose the next date, start over, edit, card info.
- **Custom study** (on Today): more new cards, review ahead, repeat what you forgot, flagged cards, one subject.
- **Your own cards:** Today > Add a card. Choose the subject and the deck, or make a new one.
- **Edit any card:** ⋯ > Edit this card. Change text, tables and pictures, and go back to the original any time.
- **Heatmap:** on Today and under Statistics.
- **iPhone widget:** Settings > iPhone widget, with the free app [Scriptable](https://scriptable.app).
- **Search** can filter: due, new, flagged, suspended, difficult, your own.
- **Delete cards:** ⋯ on a card, **Select several** in Search, or whole chapters under Settings > Cards and backup. Deleted cards can be restored.
- **Solved by mistake:** tap the ✓ in the chapter, or Search > Solved lately.
- **Start a part again:** a subject, chapter or deck, with undo.
- **Sounds and music:** built in, or your own files for each moment (MP3, M4A, WAV and FLAC work everywhere).
- **Find a topic:** the search field on the Subjects page.
- **Feedback:** Settings > Report a bug or suggest a change, or open an [issue](https://github.com/DrTakotsubo/revise/issues).
- **Radio:** your own files as stations, to switch between while you study.
- **Letters:** choose the font of the whole app, or load your own font file.
- **Statistics:** under Progress.

Not included: opening Anki's own `.apkg` files.

## Sync

**Settings > Sync between my devices** keeps your progress in a private project in your own GitHub account. You make the project and a key that works only for it. Devices are combined: for each card the latest answer counts. The theme and all settings are synced too. Card files, and pictures and sounds you chose yourself, are not: load them once on every device.

**Anki (Android app only):** Settings > Connect Anki on my laptop exchanges answers and new cards with Anki through the add-on AnkiConnect. Set a key in its settings. Use it only in your own network: it is not encrypted there.

## Themes

Tap **Theme** on the Today page: **Earth** (six earthy palettes), **Web City** (comic book red and blue), **Arc Armour** (red and gold metal with a glowing core), **Pocket Quest** (tall grass and a small companion), **Street Missions** (sunset, palms, wanted stars and a mission-passed screen) or **Beyond the Wall** (giants in the steam, blades and a last wall). Each effect of the last two can be switched off. Each has a light and a dark version. All drawings were made for this app. Every part of a theme can take a picture of your own: page and card backgrounds, buttons, the Today box, each subject, the icons and the character. Open **Settings > Look > Choose your own pictures**. They stay on your device.

## Keep your progress safe

Your progress is only on your device. Under **Settings > Cards and backup**, press **Save a backup** once a week. On a new phone, load the card files first, then the backup. Loading a backup replaces the progress on that device.

## Keys on a laptop

| Key | What it does |
|---|---|
| Space | show answer, next question, Good |
| 1 to 4 | Again, Hard, Good, Easy |
| 1 to 9 | mark a fact as missed |
| U | undo |
| R | start reviews |
| / | search |
| - | hide until tomorrow |
| @ | suspend |
| E | edit the card |
| I | card info |
| Esc | close |

## Card files

To move all your cards at once, use **Settings > Cards and backup > Export all cards**. It makes one file, `All subjects.revise`, which **Load card files** reads on another device. It holds no progress; use a backup for that.

A card file is JSON. Please load only cards you are allowed to use, and do not add card files to this project.

```json
{
  "kind": "cards", "v": 1, "subject": "My subject",
  "chapters": [{ "name": "01 First chapter", "q": [["q1", "Question", "Answer<br><small>My subject 01 · Topic · page 1</small>", ["f1"]]] }],
  "facts": { "f1": ["Single fact?", "Its answer"] },
  "looks": []
}
```

`q1` and `f1` are ids. Each must be used only once in all your files. The spacing of the reviews uses FSRS-6, the same method and the same rules as Anki.
