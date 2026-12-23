import { registerCourseTools } from './courses.js';
import { registerContentTools } from './content.js';
import { registerFileTools } from './files.js';
import { registerGradeTools } from './grades.js';
import { registerDeadlineTools } from './deadlines.js';
import { registerCommsTools } from './comms.js';
import { registerRawTools } from './raw.js';
export function registerAllTools(server) {
    registerCourseTools(server);
    registerContentTools(server);
    registerFileTools(server);
    registerGradeTools(server);
    registerDeadlineTools(server);
    registerCommsTools(server);
    registerRawTools(server);
}
export * from './helpers.js';
//# sourceMappingURL=index.js.map