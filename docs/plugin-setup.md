# ECharts plugin setup

Grafana's **Business Charts / Apache ECharts** panel has plugin ID `volkovlabs-echarts-panel`. Installing the `echarts` npm package on your workstation does not install this Grafana panel.

## Check the destination

```sh
node tools/workflow.mjs plugins work/edited.json
node tools/workflow.mjs plugins                     # prepared candidate
node tools/workflow.mjs plugins work/edited.json --offline
```

The tool searches panels recursively, including collapsed rows. If no ECharts panel is used, no plugin request is made. Otherwise it reads `/api/plugins/volkovlabs-echarts-panel/settings` on the configured destination. It checks the plugin ID and panel type; it does not use the plugin list, which can omit plugins for restricted accounts. A panel's `enabled:false` is not an app-activation failure.

Connected `check`, `stage` and `promote` run this check automatically. Missing plugins, denied access, connection failures and unexpected responses stop the command before a dashboard write. HTTP 404 can also mean an unavailable route/proxy: verify in the Grafana UI. HTTP 401/403 means unverified access, not proof of a missing plugin. Offline checks print setup guidance and record installation as pending; staging and promotion check the actual server again, so an old local result cannot bypass this requirement.

The check confirms plugin presence, not version compatibility, successful browser loading or correct layout. Inspect the preview. Business Text and other plugin dependencies still need separate verification.

## Install through Grafana

An administrator with plugin-install rights can open **Administration → Plugins and data → Plugins**, find **Business Charts**, and select **Install**. Menu labels depend on Grafana version. For Grafana Cloud, use the catalog/UI for the intended stack. Dashboard edit permission alone does not imply plugin-install permission.

## Install on a self-hosted server

On the machine/container running the target Grafana, select a version compatible with that Grafana release, then run:

```sh
grafana cli plugins install volkovlabs-echarts-panel <compatible-version>
```

Replace `<compatible-version>` with the selected release. Older installations may expose `grafana-cli plugins install` instead. Use your deployment's configured home path/plugin directory and the appropriate operating-system account. Restart Grafana using the deployment's normal procedure, then rerun the plugin check. A CLI download alone is not evidence that the running server has loaded the plugin.

For Docker or Kubernetes, declare the plugin in your image or deployment's plugin configuration and redeploy using your normal process, so it survives container replacement. Do not install it only on the workstation or in an unrelated container. Keep existing configured plugins when adding this one.

This workflow provides installation instructions rather than remote installation or automatic server restarts: a service-account token may edit dashboards without being allowed to manage the server. When working files-only, deliver this guide alongside the importable JSON and mark server plugin verification pending.

## Official references

- [Business Charts requirements and CLI installation](https://grafana.com/docs/plugins/volkovlabs-echarts-panel/latest/)
- [Grafana plugin installation, including UI, Docker and Helm](https://grafana.com/docs/grafana/latest/administration/plugin-management/plugin-install/)
- [Plugin catalog and restart guidance](https://grafana.com/grafana/plugins/volkovlabs-echarts-panel/)
