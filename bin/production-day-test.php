<?php
require __DIR__.'/../vendor/autoload.php';
use App\Kitchen\app\Repositories\Checklist\ChecklistRepository;
use App\Kitchen\app\Repositories\Production\ProductionDayRepository;
use App\Kitchen\app\Repositories\Staff\StaffRepository;
use App\Kitchen\app\Services\Checklist\ChecklistService;
use App\Kitchen\app\Services\Production\ProductionDayService;
use App\Kitchen\app\Services\Staff\StaffService;
use App\Kitchen\core\Http\ApiClient;
use App\Kitchen\core\Support\{GlobalRegistry,ShiftSession};
define('JWT_SECRET_KEY','kitchen-day-fixture-only');
$fixtureDir=getenv('KITCHEN_DAY_FIXTURE_DIR')?:sys_get_temp_dir().'/kitchen-day-mvp';
if(!is_dir($fixtureDir))mkdir($fixtureDir,0775,true);
$today=(new DateTimeImmutable('now',new DateTimeZone('Europe/Warsaw')))->format('Y-m-d');
$make=static fn(int $id,string $name,float $stock,string $life,bool $mandatory=false):array=>['id_product'=>$id,'name'=>$name,'stock_quantity'=>number_format($stock,4,'.',''),'in_stock'=>number_format($stock,4,'.',''),'inventory_initialized_at'=>'2026-10-01 06:00:00','last_movement_id'=>(string)(20+$id),'is_piece_based'=>1,'is_divisible'=>0,'unit'=>'piece','sector_id'=>null,'sector_name'=>null,'supported'=>true,'is_active'=>1,'sale_enabled'=>1,'shelf_life_category'=>$life,'is_mandatory_assortment'=>$mandatory,'default_opening'=>$stock>0||$mandatory,'previous_carryover'=>null];
$sheet=['sector_id'=>null,'sectors'=>[['id'=>1,'name'=>'Bakery'],['id'=>2,'name'=>'Kitchen']],'shop_id'=>1,'date'=>$today,'today'=>$today,'timezone'=>'Europe/Warsaw','status'=>'NOT_OPEN','revision'=>0,'read_only'=>false,'opening'=>null,'closing'=>null,'previous_date'=>null,'products'=>[$make(1,'Croissant <SSL>',10,'SSL'),$make(2,'Mandatory cake',0,'MSL',true),$make(3,'Long life juice',4,'LSL'),$make(4,'Extra bun',0,'SSL'),$make(5,'Late tart',0,'MSL'),array_replace($make(6,'Weighted dough',1.25,'MSL'),['unit'=>'kg','is_piece_based'=>0,'is_divisible'=>1])],'waste_reasons'=>[['key'=>'expiration','label'=>'Upływ terminu ważności'],['key'=>'damage','label'=>'Uszkodzenie'],['key'=>'tasting','label'=>'Degustacja'],['key'=>'quality','label'=>'Jakość'],['key'=>'other_waste','label'=>'Inne']]];
foreach($sheet['products'] as &$p){$p['sector_id']=in_array($p['id_product'],[1,4,6],true)?1:(in_array($p['id_product'],[2,5],true)?2:null);$p['sector_name']=$p['sector_id']===null?null:($p['sector_id']===1?'Bakery':'Kitchen');}unset($p);
foreach($sheet['products'] as &$p){$p['category_id']=$p['id_product']===6?30:(in_array($p['id_product'],[1,4],true)?10:($p['id_product']===3?null:20));$p['category_name']=$p['category_id']===30?'Doughs':($p['category_id']===10?'Pastries':($p['category_id']===20?'Cakes':null));$p['category_groups']=in_array($p['category_id'],[10,30],true)?[['id'=>100,'name'=>'Bakery products'],['id'=>200,'name'=>'Breakfast']]:($p['category_id']===20?[['id'=>100,'name'=>'Bakery products']]:[]);}unset($p);
$api=new class($sheet) extends ApiClient {
 public bool $planFailed=false;public array $planProducts=[];public array $calls=[];
 public function __construct(public array $sheet) {}
 public function get($url,$decode=true){$this->calls[]=['GET',$url];if(str_contains($url,'/production-plan?'))return $this->planFailed?['success'=>false,'code'=>503]:['success'=>true,'data'=>['shop_id'=>1,'date'=>$this->sheet['date'],'products'=>$this->planProducts]];if(str_ends_with($url,'/sectors'))return ['success'=>true,'data'=>['items'=>[['id'=>1,'name'=>'Bakery'],['id'=>2,'name'=>'Kitchen']]]];return ['success'=>true,'data'=>$this->sheet];}
 public function post($url,$payload){$this->calls[]=['POST',$url,$payload];return ['success'=>true,'data'=>['status'=>'OPEN','revision'=>1]];}
};
$checks=0;$check=static function(bool $ok,string $label)use(&$checks):void{++$checks;if(!$ok)throw new RuntimeException($label);};
GlobalRegistry::set('user',['shop_id'=>1,'device_id'=>7]);$service=new ProductionDayService(new ProductionDayRepository($api));
$check($service->screen()['available']===true,'Screen uses shop API');$check($service->screen()['has_shift']===false,'No writes without employee shift');
$check($service->command('open',['date'=>$today])['code']===403,'Write denied before API without shift');
$_COOKIE[ShiftSession::COOKIE]=ShiftSession::rules()->sign(9,'Employee',time(),time(),JWT_SECRET_KEY,1,$today);
$check($service->screen()['has_shift']===true,'Signed matching shift permits edits');
$photoInput=['id_product'=>1,'upload_id'=>str_repeat('a',32),'base64'=>'fixture'];$service->uploadPhoto($photoInput);$check(end($api->calls)===['POST','/shops/1/production-day/photos',$photoInput],'Photo upload uses server-resolved shop and existing shift-authenticated API client');
$payload=['request_id'=>'opening-test-key','date'=>$today,'expected_revision'=>0,'lines'=>[]];$service->command('open',$payload);
$check(end($api->calls)===['POST','/shops/1/production-day/open',$payload],'Shop resolved from server context; request preserved for replay');
$prepPayload=['workflow_version'=>2,'request_id'=>'prepare-test-key','date'=>$today,'expected_revision'=>1,'lines'=>[['id_product'=>6,'quantity'=>'2.125']]];$service->command('prepare',$prepPayload);$check(end($api->calls)===['POST','/shops/1/production-day/prepare',$prepPayload],'Preparation uses the same shop-resolved authenticated proxy and preserves replay payload');
$service->command('prepare_add',$prepPayload);$check(end($api->calls)===['POST','/shops/1/production-day/prepare_add',$prepPayload],'Additive preparation keeps the authenticated shop and idempotency payload');
$service->command('close_draft',$prepPayload);$check(end($api->calls)===['POST','/shops/1/production-day/close_draft',$prepPayload],'Closing draft retains authenticated shop and request payload');
$service->windows($today);$check(end($api->calls)===['GET','/shops/1/production-day/windows?date='.$today],'Bake-window read uses server-resolved shop');
$countPayload=['date'=>$today,'request_id'=>'count-test-key','expected_revision'=>0,'confirmed_count'=>true,'expected_check_token'=>str_repeat('a',64),'lines'=>[]];$service->command('count',$countPayload);$check(end($api->calls)===['POST','/shops/1/production-day/count',$countPayload],'Physical count uses the same authenticated shop proxy with its confirmation and context token');
GlobalRegistry::set('user',['shop_id'=>2,'device_id'=>8]);$check($service->command('open',$payload)['code']===403,'Other shop cannot reuse current shift');GlobalRegistry::set('user',['shop_id'=>1,'device_id'=>7]);
$check($service->selectSector(999)['code']===422,'Unknown sector rejected');
$check($service->selectSector(1)['success'],'Valid sector stored');
$check(\App\Kitchen\core\Support\ProductionSector::current(1)===1 && \App\Kitchen\core\Support\ProductionSector::current(2)===null,'Preference isolated by shop');
$service->screen();$check(str_contains(end($api->calls)[1],'sector_id=1'),'Selected department passed to API');
$service->selectSector(null);
$check(!str_contains(end($api->calls)[1],'date='),'Default entry leaves date selection to API');
$api->sheet['default_view']='closing';$api->sheet['status']='OPEN';$api->sheet['date']=(new DateTimeImmutable($today))->modify('-1 day')->format('Y-m-d');$api->sheet['late_closing']=true;
$lateScreen=$service->screen();$check($lateScreen['view']==='closing' && $lateScreen['has_shift'],'Overdue day uses closing view and today employee shift');
$check($lateScreen['sheet']['can_prepare']===false,'Overdue day cannot prepare today or tomorrow');
foreach(['2020-01-01','2099-12-31','invalid'] as $requested){$service->screen($requested);$check(!str_contains(end($api->calls)[1],'date='),'Caller cannot select historical, future or invalid date');}
$before=count($api->calls);$check($service->command('prepare',$prepPayload)['description']==='KITCHEN_DAY_PREVIOUS_OPEN','Preparation waits for overdue closing');$check(count(array_filter(array_slice($api->calls,$before),fn($call)=>$call[0]==='POST'))===0,'Blocked preparation never reaches write API');
$check($service->command('prepare_add',$prepPayload)['description']==='KITCHEN_DAY_PREVIOUS_OPEN','Batch preparation also waits for overdue closing');
$api->sheet=$sheet;
$api->planProducts=[['id_product'=>4,'quantity'=>12],['id_product'=>1,'quantity'=>3]];
$planned=$service->screen();$planQuantities=array_column($planned['sheet']['products'],'planned_production_quantity','id_product');
$check($planQuantities[4]===12&&$planQuantities[1]===3,'Today production receives raw planned quantities, including zero-stock products');
$check($planned['sheet']['products'][0]['stock_quantity']==='10.0000','Plan does not change carried stock');
$service->plan(2);$check(str_contains(end($api->calls)[1],'offset=2'),'Plan uses bounded day offset');$before=count($api->calls);$check(!$service->plan(3)['success']&&count($api->calls)===$before,'Out-of-range offset never reaches API');
$api->planProducts=[];$api->planFailed=true;$failedPlan=$service->screen();$check($failedPlan['available']&&$failedPlan['sheet']['production_plan_available']===false,'Unavailable planning does not block the production day or silently claim a valid plan');$api->planFailed=false;
if(!defined('ROOT'))define('ROOT','/kitchen');
$checklists=new ChecklistService(new ChecklistRepository($api), new StaffService(new StaffRepository($api)));
$controller=new \App\Kitchen\app\Http\Controllers\Production\ProductionDayController($service);
foreach(['2020-01-01','2099-12-31',['invalid']] as $requested){
    $_GET=['date'=>$requested];$before=count($api->calls);ob_start();$controller->index();$output=ob_get_clean();
    $check($output===''&&count($api->calls)===$before,'Dated page redirects without querying a chosen date');
}
$_GET=[];

$loader=new Twig\Loader\ChainLoader([new Twig\Loader\ArrayLoader(['layouts/base.twig'=>'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:Arial;margin:0;padding:16px;box-sizing:border-box}*{box-sizing:border-box}</style>'
    // Le socle de base.twig : les couleurs, le kit et ses données (icônes, dates, nombres).
    .'<link rel="stylesheet" href="/kitchen/assets/css/atelier-theme.css"><link rel="stylesheet" href="/kitchen/assets/css/kitchen-ux.css"><link rel="stylesheet" href="/kitchen/assets/css/kit.css"><script id="kitData" type="application/json">{{ kit_data()|json_encode(constant(\'JSON_HEX_TAG\'))|raw }}</script><script src="/kitchen/assets/js/kit.js"></script>'
    .'{% block head %}{% endblock %}</head><body>{% block content %}{% endblock %}</body></html>']),new Twig\Loader\FilesystemLoader(__DIR__.'/../src/app/Views')]);
// Une langue par environnement, comme en vrai : le kit parle celle de l'écran.
$twigs=[];foreach(['pl','en','fr','it','nl'] as $lang){$twigs[$lang]=new Twig\Environment($loader,['strict_variables'=>true]);$twigs[$lang]->addExtension(new App\Kitchen\core\Twig\KitExtension($lang, '2026-12-25'));}
foreach(['pl','en','fr','it','nl'] as $lang){$t=array_merge(json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/'.$lang.'/page_components.json'),true,512,JSON_THROW_ON_ERROR),json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/'.$lang.'/production_day.json'),true,512,JSON_THROW_ON_ERROR));$html=$twigs[$lang]->render('production_day/index.twig',['ROOT'=>'/kitchen','translations'=>$t,'available'=>true,'has_shift'=>true,'view'=>'opening','sheet'=>$sheet]);$check(str_contains($html,'production-day.js') && str_contains($html,'pd-dialog'),'Three-view UI renders '.$lang);$check(!str_contains($html,'<SSL>'),'Product names encoded inside JSON seed');if($lang==='pl')file_put_contents($fixtureDir.'/ui.html',$html);}
foreach(['pl','en','fr','it','nl'] as $lang){
 $t=array_merge(json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/'.$lang.'/page_components.json'),true,512,JSON_THROW_ON_ERROR),json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/'.$lang.'/production_day.json'),true,512,JSON_THROW_ON_ERROR));
 foreach([[false,'NOT_OPEN'],[true,'NOT_OPEN'],[false,'CLOSED']] as [$active,$status]){
  $html=$twigs[$lang]->render('production_day/index.twig',['ROOT'=>'/kitchen','translations'=>$t,'available'=>true,'has_shift'=>$active,'view'=>'opening','sheet'=>array_replace($sheet,['status'=>$status])]);
  $dom=new DOMDocument();@$dom->loadHTML($html);$xp=new DOMXPath($dom);
  // The drawer of the header is the only picker. Without an employee, production-day.js draws the start button at the bottom from this state.
  $check($xp->query('//*[@id="production-day" and @data-shift="'.($active?'1':'0').'"]')->length===1&&json_decode($xp->evaluate('string(//*[@id="pd-seed"])'),true)['status']===$status,'The page tells its script who is on duty and the day state in '.$lang);
  $check(json_decode($xp->evaluate('string(//*[@id="pd-translations"])'),true)['tablet_worker_start']!=='','The start button has its words in '.$lang);
  $check($xp->query('//*[@id="pd-worker-required"] | //*[contains(@class,"tablet-worker-grid")] | //*[@data-shift-action]')->length===0,'No second employee picker on the page ('.$status.($active?', employee':'').') in '.$lang);
 }
 // The day cannot be read: one sentence, one retry, and neither a help nor a date that would have nothing to say.
 $dom=new DOMDocument();@$dom->loadHTML($twigs[$lang]->render('production_day/index.twig',['ROOT'=>'/kitchen','translations'=>$t,'available'=>false,'has_shift'=>true,'view'=>'opening','sheet'=>null]));$xp=new DOMXPath($dom);
 $check($xp->query('//*[@role="alert"]//a[@data-day-retry and @href="/kitchen/production-day"]')->length===1&&str_contains($xp->evaluate('string(//*[@role="alert"])'),$t['day_unavailable']),'An unreadable day says so and offers a retry in '.$lang);
 $check($xp->query('//*[@id="pd-help" or @id="pd-business-date" or @id="pd-seed" or @id="pd-dialog"]')->length===0,'Nothing empty around an unreadable day in '.$lang);
}
$dispatcher=FastRoute\simpleDispatcher(require __DIR__.'/../src/core/Bootstrap/routes.php');
foreach([['GET','/production-plan'],['GET','/production-day'],['GET','/production-day/data'],['GET','/production-day/windows'],['POST','/production-day/open'],['POST','/production-day/adjust'],['POST','/production-day/close'],['POST','/production-day/prepare'],['POST','/production-day/prepare_add'],['POST','/production-day/close_draft'],['POST','/production-day/count'],['POST','/production-day/photos']] as [$method,$path])$check($dispatcher->dispatch($method,$path)[0]===FastRoute\Dispatcher::FOUND,'Route '.$path);
echo "Kitchen production day: $checks checks PASS\n";
