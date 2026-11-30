// skill.js — elicit_skill: how to write a spec, whole or one section.
import { z } from 'zod';
import { loadSkills, headings, section } from '../skill.js';
import { textResult, errorResult, wrap, readOnly } from './shared.js';

export function registerSkillTools(server) {
    const skills = loadSkills();
    server.registerTool(
        'elicit_skill',
        {
            title: 'How to write an ElicitJS spec',
            description:
                'The guide to writing ElicitJS specs: the JSON form, the model (dataset, schema, channels, edits, constraints), expressions, widgets and the workflow with these tools. Read it once before the first spec. Pass `section` for one part, such as "Expressions and functions" or "Widgets".',
            inputSchema: {
                skill: z.enum(Object.keys(skills)).default('elicit'),
                section: z.string().optional().describe('One `##` section by heading; a unique prefix or the words of a heading also match.'),
            },
            annotations: readOnly('How to write an ElicitJS spec'),
        },
        wrap(async ({ skill, section: name }) => {
            const text = skills[skill];
            if (!name) return textResult(text);
            const part = section(text, name);
            if (!part) return errorResult(`No section "${name}" in ${skill}. Sections: ${headings(text).join(', ')}.`);
            return textResult(part);
        }),
    );
    return skills;
}
