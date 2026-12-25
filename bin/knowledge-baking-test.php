<?php
require __DIR__.'/../vendor/autoload.php';
$_SERVER['SERVER_NAME']='localhost';$_SERVER['REQUEST_METHOD']='GET';$_GET['url']='knowledge/products/101';
foreach(['JWT_SECRET','JWT_ISSUER','JWT_ACCESS_TOKEN_EXPIRY','JWT_REFRESH_TOKEN_EXPIRY','DEFAULT_COUNTRY','CURRENCY','CURRENCY_SYMBOL','APP_NAME','APP_DESC'] as $key)$_ENV[$key]='';
require __DIR__.'/../config/app.php';require __DIR__.'/../src/core/Support/functions.php';
use App\Kitchen\core\Support\{GlobalRegistry,DeviceMode,ShopClock};
use App\Kitchen\app\Models\Knowledge\Product\ProductDetailModel;
GlobalRegistry::set('user',['shop_id'=>2,'device_id'=>7]);DeviceMode::rules()->applyConfig(null);ShopClock::remember(2,'2026-11-17');
$container=require __DIR__.'/../src/core/Container/Container.php';$controller=$container->get(\App\Kitchen\app\Http\Controllers\Controller::class);
$count=0;$check=function($ok,$message)use(&$count){++$count;if(!$ok)throw new RuntimeException($message);};
$dir=getenv('KITCHEN_BAKING_FIXTURE_DIR')?:sys_get_temp_dir().'/kitchen-baking';if(!is_dir($dir))mkdir($dir,0777,true);
$settings=['temperature_c'=>180,'preheat_temperature_c'=>200,'humidity_pct'=>0,'steam_seconds'=>0,'cooling_minutes'=>12,'program'=>'P2 <script>bad()</script>','mode'=>'Convection','fan_setting'=>'Slow','before_baking'=>"Defrost\nProof",'loading_instructions'=>'Load trays','readiness_instructions'=>'Golden crust','after_baking'=>'Cool on rack'];
$baking=['shop_id'=>2,'product_id'=>101,'stages'=>[
 ['id'=>11,'description'=>'Bake croissant','duration_seconds'=>900,'products_per_tray'=>8,'trays_per_oven'=>4,'batch_capacity'=>32,'baking_settings'=>$settings,'photo_1_url'=>'https://images.example/stage.jpg'],
 ['id'=>12,'description'=>'Legacy stage','duration_seconds'=>60,'products_per_tray'=>1,'trays_per_oven'=>1,'batch_capacity'=>1,'baking_settings'=>null],
], 'local'=>[
 'categories'=>['temperature_c'=>175,'bake_minutes'=>20,'pieces_per_tray'=>6,'ovens'=>[],'steps'=>null],
 'products'=>['temperature_c'=>190,'bake_minutes'=>18,'pieces_per_tray'=>8,'ovens'=>[['name'=>'Shop oven','capacity_trays'=>6,'heat_minutes'=>0,'change_minutes'=>2,'available_from'=>'06:00','available_until'=>'18:00']], 'steps'=>[['name'=>'Prepare tray','phase'=>'before','duration_seconds'=>0,'duration_basis'=>'tray','operators'=>[['name'=>'Baker']]]]],
]];
$baking['stages'][0]['baking_program'] = ['id'=>1, 'oven_name'=>'Main oven', 'number'=>7, 'description'=>"Steam at start\nOpen flap at end", 'active'=>true];
$baking['preparation_steps'] = [
    ['id'=>5, 'uses_oven'=>false, 'description'=>'Defrost before baking', 'duration_seconds'=>12600],
    ...$baking['stages'],
];
$baking['instructions'] = [
    'notes_1' => "Leave a gap\nKeep trays even",
    'notes_2' => "Check <script>example()</script>\nCool on rack",
    'galleries' => [
        'correct' => [
            ['id' => 1, 'url' => 'https://images.example/correct-1.jpg', 'original_name' => 'Correct 1.jpg'],
            ['id' => 2, 'url' => 'https://images.example/correct-2.jpg', 'original_name' => 'Correct 2.jpg'],
        ],
        'incorrect' => [
            ['id' => 3, 'url' => 'https://images.example/incorrect-1.jpg', 'original_name' => 'Incorrect 1.jpg'],
            ['id' => 4, 'url' => 'https://images.example/incorrect-2.jpg', 'original_name' => 'Incorrect 2.jpg'],
        ],
    ],
];
$data=['object'=>['id'=>101,'name'=>'Croissant <test>','webshop_image'=>['url'=>'https://images.example/product.jpg']],'baking_available'=>true,'baking'=>$baking];
foreach(['pl','en','fr','nl','it'] as $lang){
 GlobalRegistry::set('lang_code',$lang);ob_start();$controller->view('knowledge/product/detail',['product'=>new ProductDetailModel($data)]);$html=ob_get_clean();
 $dom=new DOMDocument();@$dom->loadHTML($html);$xp=new DOMXPath($dom);
 $check($xp->query('//*[@role="tablist" or @role="tab"]')->length===0,'One section bar, no duplicated general/baking toggle');
 $check($xp->query('//section[@id="ficheBakingPanel" and not(@hidden)]/h2')->length===1,'Baking is a titled section, always shown');
 $check($xp->query('//nav[contains(@class,"fiche-section-nav")]//a[@href="#ficheBakingPanel"]')->length===1,'Section bar leads to baking');
 $check($xp->query('//*[@data-baking-stage]')->length===3,'Ordered preparation and oven stages');
 $text=fn($query)=>trim(preg_replace('/[\s\x{00A0}]+/u',' ',$xp->evaluate('string('.$query.')')));$json=json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/'.$lang.'/knowledge.json'),true);
 $say=fn($key,$value)=>str_replace('%s',$value,$json[$key]);
 $check($text('//*[@data-baking-stage="5"]/h3')==='1. '.$json['bk_preparation_stage'].' 3 h 30'&&$text('//*[@data-baking-stage="5"]/p')==='Defrost before baking','Preparation stage: its name, its time, what to do');
 $tiles=fn($stage)=>array_map(fn($key)=>$text('//*[@data-baking-stage="'.$stage.'"]//*[@data-baking-tile="'.$key.'"]/dd/b'),['temperature','duration','per_tray','trays']);
 $check($tiles(11)===['180 °C','15 min','8','4']&&$tiles(12)===['–','1 min','1','1'],'Four figures per oven stage, a dash when unknown: '.implode(' ',$tiles(11)));
 $check($xp->query('//*[@data-baking-stage="5"]//*[@data-baking-tile]')->length===0,'No oven figures on a preparation stage');
 $row=fn($stage,$key)=>$text('//*[@data-baking-stage="'.$stage.'"]//*[@data-baking-row="'.$key.'"]/dd');
 $check($row(11,'oven')==='Main oven, '.$say('bk_program_n','7').', convection, '.$say('bk_fan','slow'),'Oven, program, mode and fan on one line: '.$row(11,'oven'));
 $check([$row(11,'preheat'),$row(11,'load'),$row(11,'check'),$row(11,'after'),$row(11,'cool')]===['200 °C','Load trays. Bake croissant.','Golden crust','Cool on rack','12 min'],'One line per instruction');
 $check($xp->evaluate('string(//*[@data-baking-stage="11"]//*[@data-baking-row="before"]/dd/span)')==="Defrost\nProof",'Instructions keep their line breaks');
 $check($xp->query('//*[@data-baking-row="steam" or @data-baking-row="humidity"]')->length===0,'Zero steam and zero humidity ask for nothing: not shown');
 // Two passes in the oven: nothing says which one the shop's values are for, they get their own line. The product's win over the category's.
 $check($text('//*[@data-baking-shop]//*[@data-baking-row="bake"]/dd')==='190 °C, 18 min, '.$say('bk_per_tray','8'),'The shop’s own values: '.$text('//*[@data-baking-shop]'));
 $check(!str_contains($text('//section[@id="ficheBakingPanel"]'),'175')&&!str_contains($text('//section[@id="ficheBakingPanel"]'),'20 min'),'The category’s values give way to the product’s');
 $shopOven=$text('//*[@data-baking-shop]//*[@data-baking-row="oven"]/dd');
 $check(str_contains($shopOven,'Shop oven')&&str_contains($shopOven,'06:00')&&str_contains($shopOven,'18:00')&&str_contains($shopOven,$say('bk_between','2')),'The shop’s oven, its hours and the time between batches: '.$shopOven);
 $check($text('//*[@data-baking-shop]//*[@data-baking-row="before"]/dd')==='Prepare tray (Baker)','The shop’s own operation and who does it');
 $check($xp->query('//*[@data-baking-stage="11"]//*[@data-baking-row="care"]//*[@data-baking-program]')->length===1,'Program resolved on its oven stage');
 $check($xp->evaluate('string(//*[@data-baking-stage="11"]//*[@data-baking-row="care"]//*[@data-baking-program])')==="Steam at start\nOpen flap at end",'Program description and line breaks preserved');
 $check($xp->evaluate('string(//*[@data-baking-note="notes_1"])')===$baking['instructions']['notes_1'],'First note preserves line breaks');
 $check($xp->evaluate('string(//*[@data-baking-note="notes_2"])')===$baking['instructions']['notes_2']&&!str_contains($html,'<script>example()</script>'),'Second note is independent and escaped');
 $check($xp->query('//*[@data-baking-gallery="correct"]//button')->length===2,'Correct gallery images');
 $check($xp->query('//*[@data-baking-gallery="incorrect"]//button')->length===2,'Incorrect gallery images');
 $check(!str_contains($html,'<script>bad()</script>')&&!str_contains($html,'P2 &lt;script&gt;'),'Catalogue program replaces legacy text');
 foreach($json as $key=>$label)if(str_starts_with($key,'bk_'))$check($label!=='','Baking label translated');
 $check(!preg_match('/\bbk_[a-z]/',strip_tags($html))&&!preg_match('/%[s12]\b/',$text('//section[@id="ficheBakingPanel"]')),'No untranslated keys');
 file_put_contents($dir.'/baking-'.$lang.'.html',$html);
}
GlobalRegistry::set('lang_code','pl');
foreach(['empty'=>true,'unavailable'=>false] as $name=>$available){$variant=$data;$variant['baking_available']=$available;$variant['baking']=['stages'=>[],'local'=>[]];ob_start();$controller->view('knowledge/product/detail',['product'=>new ProductDetailModel($variant)]);file_put_contents($dir.'/baking-'.$name.'.html',ob_get_clean());}
$variant = $data;
$variant['baking'] = ['stages' => [], 'local' => [], 'instructions' => ['notes_2' => "Partial configuration\nWithout a shop program"]];
ob_start();
$controller->view('knowledge/product/detail', ['product' => new ProductDetailModel($variant)]);
file_put_contents($dir.'/baking-partial.html', ob_get_clean());
// The usual sheet, one pass in the oven: one list, the shop's differences under the figure.
use App\Kitchen\app\Models\Knowledge\Product\BakingPlan;
$fr=json_decode(file_get_contents(__DIR__.'/../src/core/I18n/translations/page/fr/knowledge.json'),true);
$one=['stages'=>[array_replace($baking['stages'][0],['duration_seconds'=>930,'batch_capacity'=>30,'baking_settings'=>array_replace($settings,['steam_seconds'=>10,'humidity_pct'=>40,'mode'=>'CO2'])])],'instructions'=>['notes_1'=>'Laisser 4 cm entre les pièces'],
 'local'=>['categories'=>['temperature_c'=>175,'bake_minutes'=>20,'pieces_per_tray'=>8,'ovens'=>[['name'=>'Main oven','capacity_trays'=>6,'heat_minutes'=>20,'change_minutes'=>2,'available_from'=>'05:00','available_until'=>'14:00']],'steps'=>[['name'=>'Dorer','phase'=>'before','duration_seconds'=>90,'duration_basis'=>'tray','operators'=>[]]]],
 'products'=>['temperature_c'=>190,'bake_minutes'=>null,'pieces_per_tray'=>null,'ovens'=>[],'steps'=>null]]];
$plain=fn($text)=>str_replace("\u{00A0}",' ',$text);
$plan=BakingPlan::build($one,$fr);$stage=$plan['stages'][0];
$check(!$plan['titled']&&$plan['rows']===[]&&$plan['shop']===[]&&count($plan['stages'])===1,'One stage: no title, one list');
$check(array_map(fn($tile)=>$plain($tile['value'].'|'.$tile['here'].'|'.($tile['note']??'')),$stage['tiles'])===['180 °C|Ici : 190 °C|','15 min 30|Ici : 20 min|','8||','4|Ici : 6|30 par fournée'],'The shop’s temperature wins over the category’s; equal values are not repeated; an unusual batch is said');
$lines=fn($plan,$key)=>array_map(fn($line)=>$plain($line['text']),current(array_filter($plan,fn($row)=>$row['key']===$key))['lines']??[]);
$check($lines($stage['rows'],'oven')===['Main oven, programme 7, CO2, ventilation : slow','Libre de 05:00 à 14:00, 2 min entre deux fournées'],'The oven, its hours and the time between batches; « CO2 » keeps its capitals');
$check([$lines($stage['rows'],'preheat'),$lines($stage['rows'],'steam'),$lines($stage['rows'],'humidity')]===[['200 °C, 20 min'],['10 s'],['40 %']],'Preheating, steam and humidity when there is something to do');
$check($lines($stage['rows'],'before')===["Defrost\nProof",'Dorer, 1 min 30 par plaque'],'The category’s operations when the product has none of its own');
$check($lines($stage['rows'],'care')===['Laisser 4 cm entre les pièces',"Steam at start\nOpen flap at end"],'What to be careful about, last');
$check(array_column($stage['rows'],'key')===['oven','preheat','steam','humidity','before','load','check','after','cool','care'],'In the order of the work');
$own=$one;$own['local']['products']['steps']=[];$check($lines(BakingPlan::build($own,$fr)['stages'][0]['rows'],'before')===["Defrost\nProof"],'An empty list of the product means no operation');
$off=$one;$off['stages'][0]['baking_program']['active']=false;$check(in_array('Programme retiré',$lines(BakingPlan::build($off,$fr)['stages'][0]['rows'],'oven'),true),'A retired program is said');
$legacy=$one;$legacy['stages'][0]['baking_program']=null;$check(str_starts_with($lines(BakingPlan::build($legacy,$fr)['stages'][0]['rows'],'oven')[0],'programme P2 <script>'),'Without a catalogue program, the sheet’s own text');
$two=$one;$two['local']['categories']['ovens'][]=['name'=>'Petit four','capacity_trays'=>3,'heat_minutes'=>15,'change_minutes'=>0,'available_from'=>null,'available_until'=>null];
$check($lines(BakingPlan::build($two,$fr)['stages'][0]['rows'],'oven')===['Main oven, programme 7, CO2, ventilation : slow','Main oven, plaques : 6, préchauffage : 20 min, libre de 05:00 à 14:00, 2 min entre deux fournées','Petit four, plaques : 3, préchauffage : 15 min'],'Several ovens: one line each');
$shopOnly=BakingPlan::build(['stages'=>[],'local'=>$one['local']],$fr);$check($plain($shopOnly['stages'][0]['tiles'][0]['value'])==='190 °C'&&$shopOnly['stages'][0]['tiles'][0]['here']===''&&$lines($shopOnly['stages'][0]['rows'],'oven')[0]==='Main oven','No stage from the head office: the shop’s settings are the figures');
$check(BakingPlan::build(['stages'=>[],'local'=>['categories'=>['ovens'=>[],'steps'=>null]]],$fr)['stages']===[],'Nothing set anywhere: nothing drawn');
$cold=BakingPlan::build(['stages'=>[['id'=>1,'uses_oven'=>false,'description'=>'Sortir du froid']],'instructions'=>['notes_1'=>'Garder au frais']],$fr);$check($lines($cold['rows'],'care')===['Garder au frais'],'A single stage without oven keeps the product’s remarks');
$half=$one;$half['stages'][0]['baking_settings']['temperature_c']=182.5;$check([$plain(BakingPlan::build($half,$fr)['stages'][0]['tiles'][0]['value']),$plain(BakingPlan::build($half,$fr,'.')['stages'][0]['tiles'][0]['value'])]===['182,5 °C','182.5 °C'],'The decimal sign of the language');
$check(array_map(fn($s)=>$plain(BakingPlan::duration($s)),[0,45,60,90,1320,12600,3600])===['0 min','45 s','1 min','1 min 30','22 min','3 h 30','1 h'],'Oven times to the second');
$variant['baking']=$two;GlobalRegistry::set('lang_code','fr');ob_start();$controller->view('knowledge/product/detail',['product'=>new ProductDetailModel($variant)]);file_put_contents($dir.'/baking-shop.html',ob_get_clean());GlobalRegistry::set('lang_code','pl');
// Repository reads only the signed-in shop's settings and keeps general data if unavailable.
$api=new class($data) extends \App\Kitchen\core\Http\ApiClient {
 public array $calls=[];public bool $fail=false;public int $shop=2;
 public function __construct(private array $sheet){}
 public function get($path,$decode=true){$this->calls[]=$path;if(str_contains($path,'baking-parameters'))return ['success'=>!$this->fail,'data'=>array_replace($this->sheet['baking'],['shop_id'=>$this->shop])];if(str_contains($path,'webshop-image'))return ['success'=>true,'data'=>['image'=>['url'=>'https://images.example/product.jpg']]];return ['success'=>true,'data'=>['object'=>$this->sheet['object']]];}
};
$repository=new \App\Kitchen\app\Repositories\Knowledge\Product\TechnicalSheetRepository($api);
$check($repository->getById(101)->isBakingAvailable(),'Baking read succeeds');$check(in_array('/shops/2/products/101/baking-parameters',$api->calls,true),'Shop-scoped API used');
$check($repository->getById(101)->getBaking()['instructions']===$baking['instructions'],'Read-through preserves API product instructions');
$api->fail=true;$failed=$repository->getById(101);$check(!$failed->isBakingAvailable()&&$failed->getName()==='Croissant <test>','General card survives optional baking failure');
$api->fail=false;$api->shop=9;$check(!$repository->getById(101)->isBakingAvailable(),'Unexpected shop response rejected');
GlobalRegistry::set('user',['shop_id'=>9,'device_id'=>8]);
$check($repository->getById(101)->isBakingAvailable()&&in_array('/shops/9/products/101/baking-parameters',$api->calls,true),'Changed session shop selects different endpoint');
echo "Knowledge baking: $count checks PASS\n";
