import type { AristotleSkill, SkillContext } from '../types'
const repo = ['github.repository'] as const, file = ['github.file'] as const
const issue = ['github.issue'] as const, pull = ['github.pull_request'] as const
const available = (c: SkillContext) => c.sourceReady
const preview = () => 'Visible GitHub page content (up to 30,000 characters)'
const ask = (prompt: string) => () => ({kind:'ask' as const,prompt,appDocument:true})
export const githubSkills: AristotleSkill[] = [
  {id:'github.explain-repo',app:'github',pageTypes:repo,title:'Explain repository',keywords:['summary','readme'],priority:10,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Explain this repository from the visible README and page details. State what is not visible.')},
  {id:'github.architecture',app:'github',pageTypes:repo,title:'Architecture overview',keywords:['framework','structure'],priority:9,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Outline the architecture supported by visible repository content only. Do not claim unseen files or dependencies.')},
  {id:'github.important-files',app:'github',pageTypes:repo,title:'Important files',keywords:['entrypoints','structure'],priority:8,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Identify important files visible on this repository page and explain why each may matter. Do not invent filenames.')},
  {id:'github.todos',app:'github',pageTypes:repo,title:'Find TODOs',keywords:['tasks','fixme'],priority:7,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Find TODO or FIXME items explicitly visible on this page. Do not claim a repository-wide search.')},
  {id:'github.explain-file',app:'github',pageTypes:file,title:'Explain file',keywords:['code','summary'],priority:10,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Explain only the visible code in this file. Identify missing context.')},
  {id:'github.explain-selection',app:'github',pageTypes:file,title:'Explain selected code',keywords:['selection','snippet'],priority:9,
    requiresAI:true,requiresSelection:true,availability:c=>available(c)&&c.hasSelection,preview:()=> 'Selected code plus surrounding visible page',
    execute:ask('Explain the selected code in context. Preserve technical details and note uncertain dependencies.')},
  {id:'github.dependencies',app:'github',pageTypes:file,title:'Find dependencies',keywords:['imports','modules'],priority:8,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('List dependencies explicitly imported or referenced in the visible file. Do not infer unseen dependencies.')},
  {id:'github.summarize-issue',app:'github',pageTypes:issue,title:'Summarize issue',keywords:['summary'],priority:10,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Summarize this visible issue and distinguish the original report from comments.')},
  {id:'github.requirements',app:'github',pageTypes:issue,title:'Extract requirements',keywords:['acceptance','tasks'],priority:9,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Extract explicit requirements from this visible issue. Do not invent acceptance criteria.')},
  {id:'github.investigation',app:'github',pageTypes:issue,title:'Investigation plan',keywords:['debug','plan'],priority:8,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Suggest an investigation plan grounded in this visible issue. Label suggestions separately from stated requirements.')},
  {id:'github.summarize-pr',app:'github',pageTypes:pull,title:'Summarize changes',keywords:['pull request','diff'],priority:10,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Summarize the visible pull request description and diff. State when the diff is incomplete or unavailable.')},
  {id:'github.risks',app:'github',pageTypes:pull,title:'Review risk areas',keywords:['pull request','review'],priority:9,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Identify risk areas supported by the visible pull request. Separate observed changes from possible risks.')},
  {id:'github.explain-diff',app:'github',pageTypes:pull,title:'Explain changed code',keywords:['pull request','diff'],priority:8,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Explain only the changed code visible in the pull request. If no diff is visible, say so.')},
  {id:'github.tests',app:'github',pageTypes:pull,title:'Likely affected tests',keywords:['pull request','test'],priority:7,
    requiresAI:true,requiresSource:true,availability:available,preview,execute:ask('Identify likely affected tests from the visible pull request. Label suggestions and do not invent existing test files.')},
]
