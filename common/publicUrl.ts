const LPAR_PATH = '/home/lpar2rrd/lpar2rrd';
const UI_PATH = 'client';

export const isNewerVersion = (oldVer: string, newVer: string): boolean => {
  const oldParts = oldVer.split('.');
  const newParts = newVer.split('.');
  for (let i = 0; i < newParts.length; i++) {
    const a = ~~newParts[i]; // parse int
    const b = ~~oldParts[i]; // parse int
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

export const getVersionCategories = (version: string): { major: number; minor: number; patch: number } => {
  const parts = version.split('.');
  return {
    major: ~~parts[0],
    minor: ~~parts[1],
    patch: ~~parts[2],
  };
}

export const getPublicUrl = async () => {
  const publicUrl = '';
  try {
    const fs = await import('fs');
    // Check if Virtual Appliance
    if (fs.existsSync(LPAR_PATH)) {
      if (fs.existsSync(LPAR_PATH + '/etc/.magic')) {
        const envFile = fs.readFileSync(LPAR_PATH + '/etc/.magic', { encoding: 'utf8', flag: 'r' });
        if (envFile.includes("VI_IMAGE")) {
          if (fs.existsSync(LPAR_PATH + '/etc/version.txt')) {
            const versionFile = fs.readFileSync(LPAR_PATH + '/etc/version.txt', { encoding: 'utf8', flag: 'r' });
            const lines = versionFile.trim().split('\n');
            const lastLine = lines[lines.length - 1];
            const version = lastLine.slice(0, 4);
            if (isNewerVersion('7.59', version)) {
              return 'xormon-ng';
            }
          }
        }
      }
    }
  } catch (e) {
    console.error('Failed to check lpar data', e);
  }

  return publicUrl !== '' ? publicUrl : null;
}
export const setPublicUrlToUI = async (url: string) => {
  try {
    const fs = await import('fs');

    // index.html
    let html = fs.readFileSync(UI_PATH + "/index.html", { encoding: 'utf8', flag: 'r' });
    html = html.replace(">var publicUrl<", `>var publicUrl=${url ? `'/${url}'` : url};<`); // old build
    html = html.replace("var publicUrl;", `var publicUrl=${url ? `'/${url}'` : url};`); // vite build
    if (url !== undefined && url !== null) {
      if (!html.includes(`${url}/static/`)) {
        html = html.replace(/static\//g, `${url}/static/`);
      }
      if (!html.includes(`${url}/assets/`)) {
        html = html.replace(/assets\//g, `${url}/assets/`);
      }
      if (!html.includes(`/${url}/`)) {
        html = html.replaceAll(`/index-`, `/${url}/index-`);
        html = html.replaceAll(`/style-`, `/${url}/style-`);
      }

    }
    fs.writeFileSync(UI_PATH + "/index.html", html);

    if (url !== undefined && url !== null) {


      //#region old build block

      // every css file
      if (fs.existsSync(UI_PATH + "/static/css")) {
        const cssFiles = fs.readdirSync(UI_PATH + "/static/css");
        for (const cssFile of cssFiles) {
          let file = fs.readFileSync(UI_PATH + "/static/css/" + cssFile, { encoding: 'utf8', flag: 'r' });
          if (!file.includes(`${url}/static/`) && !file.includes(`${url}\\/static/`)) {
            file = file.replace(/static\//g, `${url}/static/`);
            fs.writeFileSync(UI_PATH + "/static/css/" + cssFile, file);
          }
        }
      }

      // every js file
      if (fs.existsSync(UI_PATH + "/static/js")) {
        const jsFiles = fs.readdirSync(UI_PATH + "/static/js");
        for (const jsFile of jsFiles) {
          let file = fs.readFileSync(UI_PATH + "/static/js/" + jsFile, { encoding: 'utf8', flag: 'r' });
          if (!file.includes(`${url}/static/`) && !file.includes(`${url}\\/static/`)) {
            file = file.replace(/static\//g, `${url}\\/static/`);
            fs.writeFileSync(UI_PATH + "/static/js/" + jsFile, file);
          }
        }
      }

      //#endregion

      // vite build block (with assets dir)
      if (fs.existsSync(UI_PATH + "/assets")) {
        const allFiles = fs.readdirSync(UI_PATH + "/assets");
        for (const jFile of allFiles) {
          if (!/.*\.(js|ts|css)$/.test(jFile.toLowerCase()))
            continue;
          let file = fs.readFileSync(UI_PATH + "/assets/" + jFile, { encoding: 'utf8', flag: 'r' });
          if (!file.includes(`${url}/assets/`) && !file.includes(`${url}\\/assets/`)) {
            file = file.replace(/assets\//g, `${url}\\/assets/`);
            fs.writeFileSync(UI_PATH + "/assets/" + jFile, file);
          }
        }
      }

      // theme
      if (fs.existsSync(UI_PATH + "/theme")) {
        const allFiles = fs.readdirSync(UI_PATH + "/theme");
        for (const jFile of allFiles) {
          if (!/.*\.(css)$/.test(jFile.toLowerCase()))
            continue;
          let file = fs.readFileSync(UI_PATH + "/theme/" + jFile, { encoding: 'utf8', flag: 'r' });
          if (!file.includes(`${url}/assets/`) && !file.includes(`${url}\\/assets/`)) {
            file = file.replace(/assets\//g, `${url}\\/assets/`);
            fs.writeFileSync(UI_PATH + "/theme/" + jFile, file);
          }
        }
      }

      // vite build block (without assets dir)
      // if (!await fs.existsSync(UI_PATH + "/assets") && !await fs.existsSync(UI_PATH + "/static")) {
      //   const allFiles = await fs.readdirSync(UI_PATH);
      //   const fileNames =  allFiles.filter(file => /.*\.(js|ts|map)$/.test(file.toLowerCase()));

      //   for (const jFile of allFiles) {
      //     if (!/.*\.(js|ts|map)$/.test(jFile.toLowerCase()))
      //       continue;
      //     let file = await fs.readFileSync(UI_PATH + "/" + jFile, { encoding: 'utf8', flag: 'r' });
      //     if (!file.includes(`/${url}/`)) {
      //       for (const fileName of fileNames) {
      //         file = file.replaceAll(`./${fileName}`,`./${url}/${fileName}`);
      //       }

      //       await fs.writeFileSync(UI_PATH + "/" + jFile, file);
      //     }
      //   }
      // }

    }
    // else if (fs.existsSync(UI_PATH + "/assets")) {
    //   // vite sourceRoot=""
    //   const allFiles = fs.readdirSync(UI_PATH + "/assets");
    //   for (const jFile of allFiles) {
    //     if (!/.*\.map$/.test(jFile.toLowerCase()))
    //       continue;
    //     let file = fs.readFileSync(UI_PATH + "/assets/" + jFile, { encoding: 'utf8', flag: 'r' });
    //     if (!file.includes(`"sourceRoot": "",`)) {
    //       file = file.replace('"sources":', `"sourceRoot": "",\n"sources":`);
    //       fs.writeFileSync(UI_PATH + "/assets/" + jFile, file);
    //     }
    //   }
    // }

  } catch (err) {
    console.error('Failed to set public URL for UI', err);
  }
}

export const setPublicUrlToSourceMaps = async (url: string) => {
  try {
    const fs = await import('fs');

    if (url != null) {

      // source maps
      if (fs.existsSync(UI_PATH + "/assets")) {
        const allFiles = fs.readdirSync(UI_PATH + "/assets");
        for (const jFile of allFiles) {
          if (!/.*\.(map)$/.test(jFile.toLowerCase()))
            continue;
          let file = fs.readFileSync(UI_PATH + "/assets/" + jFile, { encoding: 'utf8', flag: 'r' });
          if (file.includes(`"sourceRoot": "${url}"`))
            break;
          file = file.replace(/assets\//g, `${url}\\/assets/`);
          file = file.replace('"sources":', `"sourceRoot": "${url}",\n"sources":`);
          fs.writeFileSync(UI_PATH + "/assets/" + jFile, file);
        }
      }

    } else if (fs.existsSync(UI_PATH + "/assets")) {
      // vite sourceRoot=""
      const allFiles = fs.readdirSync(UI_PATH + "/assets");
      for (const jFile of allFiles) {
        if (!/.*\.map$/.test(jFile.toLowerCase()))
          continue;
        let file = fs.readFileSync(UI_PATH + "/assets/" + jFile, { encoding: 'utf8', flag: 'r' });
        if (!file.includes(`"sourceRoot": "",`)) {
          file = file.replace('"sources":', `"sourceRoot": "",\n"sources":`);
          fs.writeFileSync(UI_PATH + "/assets/" + jFile, file);
        } else {
          break;
        }
      }
    }

  } catch (err) {
    console.error('Failed to set public URL for UI source maps', err);
  }
}