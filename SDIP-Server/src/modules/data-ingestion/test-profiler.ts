import { profileWorkbook } from './file-profiler.service.js'

const profile = profileWorkbook(
  'C:\\Users\\Xolile Nxiweni\\Downloads\\Secutel Data Insight Platform\\SDIP-Server\\data\\uploads\\27e279ee-6668-4d58-9ced-cd64bbd43401-VV_Maintenance_Report_cleaned.xlsx',
)

console.log(JSON.stringify(profile, null, 2))