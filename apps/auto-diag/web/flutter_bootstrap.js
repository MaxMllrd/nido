{{flutter_js}}
{{flutter_build_config}}

// L'appli s'affiche dans #app, sous la barre « Mes ateliers » du kit commun.
_flutter.loader.load({
  onEntrypointLoaded: async (engineInitializer) => {
    const appRunner = await engineInitializer.initializeEngine({
      hostElement: document.getElementById('app'),
    });
    await appRunner.runApp();
  },
});
