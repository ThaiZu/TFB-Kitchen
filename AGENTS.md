# Instrukcje dla agentów TFB-Kitchen

## Publikacja zmian

- Pracuj na `master-pending`. Przed edycją pobierz aktualny stan zdalny i sprawdź status. Jeśli gałąź robocza nie istnieje, utwórz ją z `origin/master`. Zachowaj istniejące zmiany i historię.
- Po zakończeniu zadania przetestuj zmiany, wykonaj commit i push wyłącznie na `master-pending`. Otwórz lub zaktualizuj PR do `master` do ręcznego przeglądu przez właściciela.
- Nie wykonuj commitów ani pushy na `main` lub `master`. Nie scalaj PR, nie włączaj automatycznego scalania i nie uruchamiaj wdrożenia. Decyzja o scaleniu i samo scalenie należą do właściciela.
- Zachowaj gałąź `master-pending` także po ręcznym scaleniu. Nie usuwaj jej i nie nadpisuj jej historii przez force push.
