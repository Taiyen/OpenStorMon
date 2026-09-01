import util from "util";

/**
 * Logs detailed information about an object or variable to the console in a structured and readable format.
 *
 * @param {any} obj - The object or variable to inspect and log.
 * @param {string} [title] - An optional title for the log message. Defaults to a derived name based on the object's type or key.
 * @param {number} [depth=7] - The depth level for inspecting nested objects. Defaults to 7.
 * @return {void} No return value as the method logs information to the console.
 */
export default function vrDump( obj: any, title?: string, depth: number = 7 ) {

    const fileName = new Error().stack?.split( '\n' )[ 2 ]?.split( '(' )[ 1 ]?.split( ')' )[ 0 ]?.split( '/' ).pop();

    let varName    = '';
    let objectType = typeof ( obj );
    if ( obj.constructor.name === 'Object' ) {
        for ( const key in obj ) {
            if ( obj.hasOwnProperty( key ) ) {
                varName = key;
                break;
            }
        }
        objectType = typeof ( obj[varName] );
    } else {
        varName = obj.constructor.name;
    }
    if ( title === undefined ) {
        title = varName;
    }

    const separator = '----------------------------------';
    let titleLine   = '\n\n/' + separator + '\n' + fileName + ' ' + title + ' - ' + objectType + ':\n';
    console.log( titleLine + util.inspect( obj, { depth: depth, colors: true, compact: true } ) + '\n\\' + separator );
}
