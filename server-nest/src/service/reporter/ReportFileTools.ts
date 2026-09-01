import { Dirent } from "fs";
import { readdir, rm, stat } from "fs/promises";
import * as pathUtils from "path";
import { Reporter } from "./Reporter";

export class ReportFileTools {

    private static async removeIfOldEnough(filePath: string, olderThanDate: Date) {
        try {
            const fileStat = await stat(filePath);
            if (fileStat.ctime >= olderThanDate) {

                return 0;
            }
            await rm(filePath);

            return 1;

        } catch (e) {
            Reporter.winstonLogger.warn(e);

            return 0;
        }
    }


    static async clearTmpDir(olderThanDate: Date) {
        const directoryContent: Dirent[] = await readdir(Reporter.getReportTmpPath(), { withFileTypes: true });
        const fileDirents = directoryContent.filter(dirent => dirent.isFile());
        const fileFullPaths = fileDirents.map(fileDirent => pathUtils.join(fileDirent.parentPath, fileDirent.name));
        const removePromises = fileFullPaths.map(filePath => ReportFileTools.removeIfOldEnough(filePath, olderThanDate));

        const removed = await Promise.all(removePromises);
        const removedCount = removed.reduce((a, b) => (a + b), 0);
        Reporter.winstonLogger.info(`Reporter: ${removedCount} temporary Report files were deleted.`)
    }
}
