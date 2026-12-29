# Makiety firm

Pliki źródłowe dla strony głównej i widoku `/demo/konfigurator`. Do przeglądarki trafiają wyłącznie warianty z `public/miniatures`. Aplikacja nie wymaga Blendera na serwerze.

| Scena w Blenderze | Branża w konfiguratorze | Model |
| --- | --- | --- |
| [Kawiarnia](cafe.blend) | `gastronomia` | `cafe-v1.glb` |
| [Salon fryzjerski](salon.blend) | `wizyty` | `salon-v1.glb` |
| [Serwis rowerowy](workshop.blend) | `fachowcy` | `workshop-v1.glb` |

## Uliczka na stronie głównej

[Scena uliczki](street.blend) zawiera trzy lokale i ich otoczenie. Strona główna pobiera na początku jeden obraz WebP. Wskazanie ulicy myszą albo wybranie lokalu uruchamia Three.js. Kliknięcie witryny, tarasu, bocznego szyldu lub przycisku pod sceną wybiera lokal i przekazuje branżę do konfiguratora. Przycisk „Cała ulica” i Escape przywracają szeroki kadr. Tryb ograniczonego ruchu pomija przejazd, a przy braku WebGL dostępne są cztery ujęcia statyczne.

Plik `street-v1.glb` zawiera bruk, lampy, girlandy i panoramę. Położenia lokali i żarówek są zapisane w polu `extras` węzła. Lokale to te same trzy pliki GLB, których używa konfigurator. Współrzędne punktów dla kamery i obszarów klikalnych są w `street-camera.ts` oraz `street.runtime.ts`. Za odbicia na asfalcie i światło odpowiada `street-lighting.ts`.

Po zmianie otoczenia wyeksportuj je z katalogu `docs/miniatures` z użyciem zależności opisanych niżej.

```sh
blender -b --factory-startup --disable-autoexec street.blend --python-exit-code 1 -P export-street.py
node pack.mjs street
```

Przenieś wynik z `renders/web/` do `public/miniatures/`. Po zmianie modeli, światła albo kadru odtwórz też obrazy WebP. Uruchom lokalnie stronę z nowymi modelami na porcie 4200. Mając Chrome i pakiet Playwright, uruchom `node capture-street.mjs 4200` z katalogu `docs/miniatures`. Sprawdź obrazy w `renders/web/` i skopiuj osiem wariantów do `public/miniatures/`. Wersjonuj nazwy plików w generatorach i odwołaniach w aplikacji łącznie. Przy zmianie położenia lokali zaktualizuj również obszary wyboru na obrazie w `street.ts`.

## Podgląd i obsługa w konfiguratorze

Uruchom `npm start` z głównego katalogu repozytorium. Przeciągnięcie w poziomie obraca makietę. Po ustawieniu fokusu na przycisku obrotu działają strzałki oraz klawisz Home. Księżyc i słońce przełączają światło. Wybrana branża trafia do konfiguratora jako parametr `branza`.

WebP pokazuje scenę podczas ładowania i w razie braku WebGL 2. Ruch myszy nad makietą, przeciągnięcie palcem lub użycie przycisku obrotu albo światła uruchamia Three.js. Przy ograniczeniu ruchu lub transmisji danych samo przesunięcie myszy nie pobiera modelu. Przyciski wyboru branży działają także z obrazem statycznym.

## Praca ze źródłami

Pliki przygotowano w Blenderze 4.5.3 LTS. Otwórz wybrany plik, użyj F12 do renderu dziennego. Litery są siatkami. Zachowaj kamerę ortograficzną, proporcje obrazu 20:17, nazwę sceny i położenie początku układu współrzędnych. W scenach zastosowano po jednym materiale Principled BSDF o jednolitym kolorze na obiekt. Skrypt nie eksportuje tekstur ani animacji z osi czasu.

Zapisz plik po zmianach. Z katalogu `docs/miniatures` uruchom polecenia z poniższego przykładu. Do przygotowania plików potrzebny jest Blender dostępny jako `blender` lub jego pełna ścieżka, Node 24, meshoptimizer 1.1.1 i sharp 0.35.5. Pakiety narzędziowe są osobne od aplikacji.

```sh
npm install --prefix . --no-save --package-lock=false meshoptimizer@1.1.1 sharp@0.35.5
blender -b --factory-startup --disable-autoexec cafe.blend --python-exit-code 1 -P export.py
node pack.mjs cafe
```

Dla pozostałych scen użyj nazw `salon` lub `workshop`. Pliki powstają w `renders/web/`. Przy zmianie samego oświetlenia interaktywnego dodaj na końcu komendy Blendera `-- --mesh-only`, aby pominąć render WebP.

Eksporter ogranicza geometrię do przedniego wycinka widocznego dla kamery. Współrzędne punktów światła i kolorów materiałów służą do obliczeń z wyprzedzeniem. Atrybut `_LIGHT` zawiera natężenie ciepłego światła i maskę emisji. Materiał z `miniature.runtime.ts` miesza światło dzienne i nocne w trakcie przejścia. Standardowy podgląd GLB pokazuje wariant dzienny i wymaga obsługi EXT_meshopt_compression.

Przed podmianą obejrzyj scenę z obu stron przy maksymalnym obrocie 60 stopni oraz sprawdź oba tryby oświetlenia. Przy wymianie zasobów publicznych zmień wersję w nazwach plików i w `miniature.ts`, ponieważ serwer ustawia długi czas przechowywania. Uruchom `npm run build` oraz `npm test -- --watch=false` z głównego katalogu aplikacji.
