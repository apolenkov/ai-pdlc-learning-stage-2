# Как предложить изменение

This kit is a teaching repository for step 2 of the AI PDLC Learning course. Course participants work in their own forks and never send pull requests here. Changes to the kit itself go through the steps below.

## Если вы проходите курс

Изменения в этот репозиторий вносить не нужно. Сделайте fork и работайте в личных ветках `course/your_login/...`: PR идут между двумя личными ветками вашего fork, а не в общую `main`. Порядок описан в [README.md](README.md) и [AGENTS.md](AGENTS.md).

## Если вы хотите поправить сам комплект

1. Откройте issue и опишите проблему: неточность в тексте, битая ссылка, расхождение между документами. Уязвимости в issue не описывайте, для них есть [SECURITY.md](SECURITY.md).
2. Создайте ветку от актуальной `main` в своём fork и вносите правки только в нужные файлы. Исходные сценарии, значения сброса и число сценариев по шагам повторяются в нескольких документах намеренно, поэтому правьте их везде сразу: проверку это ловит.
3. Перед PR запустите проверки с Node.js 26:

   ```bash
   npm ci --prefix scripts --ignore-scripts && npm run check --prefix scripts
   ```

4. Пишите сообщения коммитов по [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) на английском: `type(scope): description`, например `docs(readme): describe the first steps`.
5. Откройте PR в `main`. Workflow `check` запустится сам и должен пройти. Проверка ссылок `links` ходит в сеть и запускается вручную: `gh workflow run links.yml`.
6. Сопровождающий смотрит PR и сливает его. Автоматическая проверка и ИИ одобрение не заменяют.

Что именно проверяет `check` и как устроен CI, описано в [docs/maintenance.md](docs/maintenance.md).

## Лицензия

Отправляя правку, вы соглашаетесь, что она распространяется на условиях [MIT](LICENSE).
